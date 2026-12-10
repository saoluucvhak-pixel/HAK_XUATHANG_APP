using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Net;
using System.Net.Sockets;
using System.Reflection;
using System.Security.Cryptography;
using System.Web.Script.Serialization;
using Windows.Foundation;
using Windows.Data.Pdf;
using Windows.Storage.Streams;
using Windows.Graphics.Imaging;
using Windows.Media.Ocr;
using Windows.Globalization;
partial class HAKDocs {
 /* ===== SQLite (HAKDB): cùng hợp đồng với tools/hakdb/server.cjs. Tệp dữ liệu nằm NGOÀI thư mục cài. ===== */
 /* Nhật ký từ chối quyền do CHÍNH HAKDocs tạo: thời điểm, tác nhân, công ty, vai trò lấy từ phiên native; mã quyền chỉ nhận trong danh sách đóng;
   không nhận nội dung/thời điểm tùy ý từ giao diện. Giới hạn: một dòng / 60 giây / (người dùng, công ty, quyền) — lần lặp được ĐẾM và ghi vào dòng kế tiếp (repeats=N);
   tối đa 120 dòng / giờ / người dùng. Lỗi ghi nhật ký không bao giờ đổi kết quả từ chối. */
static class DenialAudit{
 static readonly string[] Perms=new[]{"report.read","biz.write","backup.run","config.paths","data.restore","period.close","license.update","templates.manage","users.manage","auth.mode","company.add"};
 static readonly Dictionary<string,long[]> Wins=new Dictionary<string,long[]>();
 static readonly Dictionary<string,long[]> Hourly=new Dictionary<string,long[]>();
 const long WindowMs=60000,HourMs=3600000;const int MaxPerHour=120;
 internal static Func<long> Clock=delegate(){return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();};
 [ThreadStatic] internal static string[] Last; // {người dùng, công ty, vai trò, quyền} của lần từ chối quyền gần nhất trên luồng này
 static readonly System.Text.RegularExpressions.Regex PermRx=new System.Text.RegularExpressions.Regex(@"perm=([a-z]{2,12}\.[a-z]{2,12})");
 static readonly System.Text.RegularExpressions.Regex SeqRx=new System.Text.RegularExpressions.Regex(@"seq=(\d{1,9})");
 internal static string PermOf(object after){var m=PermRx.Match(Convert.ToString(after)??"");return m.Success?m.Groups[1].Value:"unknown";}
 internal static string SeqOf(object after){var m=SeqRx.Match(Convert.ToString(after)??"");return m.Success?m.Groups[1].Value:"";}
 internal static void Reset(){lock(Wins){Wins.Clear();Hourly.Clear();}}
 /* Trả true khi sự kiện đã được ghi HOẶC được gộp có chủ đích; false khi không ghi được (người gọi vẫn từ chối thao tác). */
 internal static bool Record(HakDb db,string user,string company,string role,string perm,string seq,bool failForTest=false){
  string wkey=null;long[] prevW=null;long[] hrow=null;
  try{
   if(db==null||String.IsNullOrEmpty(user)||String.IsNullOrEmpty(company))return false;
   if(!Perms.Contains(perm))perm="unknown";
   if(role!="admin"&&role!="entry"&&role!="view")role="unknown";
   if(user.Length>64)user=user.Substring(0,64);
   if(company.Length>64)company=company.Substring(0,64);
   long now=Clock(),repeats=0;
   lock(Wins){
    long[] h;if(!Hourly.TryGetValue(user,out h)||now-h[0]>=HourMs){h=new long[]{now,0};Hourly[user]=h;}
    long[] w;string wk=user+"|"+company+"|"+perm;Wins.TryGetValue(wk,out w);
    if(w!=null&&now-w[0]<WindowMs){w[1]++;return true;}
    if(h[1]>=MaxPerHour){if(w==null){w=new long[]{now,0};Wins[wk]=w;}w[1]++;return true;}
    repeats=w==null?0:w[1];
    wkey=wk;prevW=w;hrow=h;
    Wins[wk]=new long[]{now,0};h[1]++;
    if(Wins.Count>2000){foreach(var k in Wins.Where(kv=>now-kv.Value[0]>=WindowMs&&kv.Value[1]==0).Select(kv=>kv.Key).ToList())Wins.Remove(k);}
   }
   string after="perm="+perm+"; role="+role+(seq.Length>0?"; seq="+seq:"")+(repeats>0?"; repeats="+repeats.ToString(System.Globalization.CultureInfo.InvariantCulture):"");
   var row=new Dictionary<string,object>{{"at",now},{"actor",user},{"company_id",company},{"action","PERMISSION_DENIED"},{"entity","auth"},{"after",after}};
   if(failForTest)throw new IOException("lỗi ghi giả lập");
   db.Tx(new object[]{new Dictionary<string,object>{{"op","append"},{"table","audit_log"},{"row",row}}},new List<string>{company});
   return true;
  }catch(Exception e){
   LastErr=e.GetType().Name+": "+e.Message;
   // Ghi lỗi: trả lại suất đã giữ chỗ để sự kiện kế tiếp vẫn được ghi và số đếm lặp không bị mất.
   lock(Wins){if(wkey!=null){if(prevW!=null)Wins[wkey]=prevW;else Wins.Remove(wkey);if(hrow!=null&&hrow[1]>0)hrow[1]--;}}
   return false;
  }
 }
 internal static string LastErr=""; // chẩn đoán selftest, không chứa dữ liệu người dùng
}
class DbSession{public List<string> Scope;public string User;public DateTime Exp;public bool Bootstrap;public string Role;public bool Full;public List<string> Companies;public string ActiveCompany;public string AccountId;}
 static readonly Dictionary<string,DbSession> DbSessions=new Dictionary<string,DbSession>();
 // Pre-login (bootstrap) sessions may use only the few kv keys the sign-in gate needs. Credentials are never writable here.
 static readonly string[] BootstrapPrefixes=new[]{"hak.auth.","hak.license","hak.config.v1","hak.scope.","hak.design.","hak.theme","hak.workingYear","hak.install","hak.expiry."};
 static bool BootstrapKey(string key,bool write){
  if(String.IsNullOrEmpty(key))return false;
  if(write&&String.Equals(key,"hak.auth.v1",StringComparison.Ordinal))return false;
  foreach(var prefix in BootstrapPrefixes)if(key.StartsWith(prefix,StringComparison.Ordinal))return true;
  return false;
 }
 // Personal UI preferences any signed-in account may save (last company, theme...). Business data and credentials are never in this list.
 static readonly string[] PreferencePrefixes=new[]{"hak.auth.lastco","hak.design.","hak.theme","hak.workingYear","hak.expiry.notice.","hak.backup.snooze","hak.sf.presets","hak.draftFilter."};
 static bool PreferenceOnly(object opsObj){
  var ops=opsObj as System.Collections.IList;
  if(ops==null||ops.Count==0)return false;
  foreach(var o in ops){
   var op=o as Dictionary<string,object>;
   if(op==null||!String.Equals(Get(op,"table","") as string,"kv",StringComparison.Ordinal))return false;
   var kind=Get(op,"op","") as string;
   if(kind!="put"&&kind!="del")return false;
   var key=KvKeyOf(op);
   if(String.IsNullOrEmpty(key)||!PreferencePrefixes.Any(prefix=>key.StartsWith(prefix,StringComparison.Ordinal)))return false;
  }
  return true;
 }
 // Mọi vai trò đã đăng nhập được GHI NHẬT KÝ từ chối quyền của chính mình (append-only, action PERMISSION_DENIED, entity auth). Tác nhân/công ty vẫn do phiên ép; không ghi/xóa bảng khác.
 static bool DenialAuditOnly(object opsObj){
  var ops=opsObj as System.Collections.IList;
  if(ops==null||ops.Count==0||ops.Count>10)return false;
  foreach(var o in ops){
   var op=o as Dictionary<string,object>;
   if(op==null||!String.Equals(Get(op,"table","") as string,"audit_log",StringComparison.Ordinal)||!String.Equals(Get(op,"op","") as string,"append",StringComparison.Ordinal))return false;
   var row=Get(op,"row",null) as Dictionary<string,object>;
   if(row==null||!String.Equals(Get(row,"action","") as string,"PERMISSION_DENIED",StringComparison.Ordinal)||!String.Equals(Get(row,"entity","") as string,"auth",StringComparison.Ordinal))return false;
  }
  return true;
 }
 /* H2: khóa kv được tính đúng như HakDb.OneOp dùng: put theo row.key, del theo op.key; del theo where hoặc op không rõ khóa trả null (bị từ chối với phiên giới hạn). */
 /* M2: cấu hình, giấy phép và phạm vi máy trạm chỉ quản trị được ghi; tùy chọn cá nhân (PreferencePrefixes) vẫn mở cho mọi tài khoản. */
 static readonly string[] AdminKvPrefixes={"hak.auth.","hak.config.","hak.license","hak.scope.","hak.gsync.","hak.tpl.","hak.excel.templates.","hak.yearbook.","hak.autobk","hak.sqlbk.","hak.prerestore.","hak.restore.undo.","hak.users."};
 static bool AdminOnlyKv(string key){
  if(String.IsNullOrEmpty(key))return false;
  if(PreferencePrefixes.Any(prefix=>key.StartsWith(prefix,StringComparison.Ordinal)))return false;
  return AdminKvPrefixes.Any(prefix=>key.StartsWith(prefix,StringComparison.Ordinal));
 }
 /* Nhật ký kiểm toán: người thực hiện và công ty lấy từ phiên native đã xác thực, không tin giá trị client khai. */
 static void BindAuditActor(object opsObj,DbSession ses){
  var ops=opsObj as System.Collections.IList;
  if(ops==null)return;
  foreach(var o in ops){
   var op=o as Dictionary<string,object>;
   if(op==null||!String.Equals(Get(op,"table","") as string,"audit_log",StringComparison.Ordinal)||!String.Equals(Get(op,"op","") as string,"append",StringComparison.Ordinal))continue;
   var row=Get(op,"row",null) as Dictionary<string,object>;
   if(row==null)continue;
   row["actor"]=ses.User;
   if(ses.Scope!=null&&ses.Scope.Count==1)row["company_id"]=ses.Scope[0];
  }
 }
 /* L6: quản trị phụ (không phải quản trị chính) không được ghi đè, xóa hay đổi hồ sơ của quản trị chính trong hak.auth.v1. */
 static string CanonJson(object o){
  var d=o as Dictionary<string,object>;if(d!=null)return "{"+String.Join(",",d.Keys.OrderBy(k=>k,StringComparer.Ordinal).Select(k=>Json.Serialize(k)+":"+CanonJson(d[k])))+"}";
  var l=o as System.Collections.IList;if(l!=null){var p=new List<string>();foreach(var x in l)p.Add(CanonJson(x));return "["+String.Join(",",p)+"]";}
  return Json.Serialize(o);
 }
 static Dictionary<string,object> AuthRecordOf(HakDb db){
  var rows=(List<Dictionary<string,object>>)db.Query(new Dictionary<string,object>{{"table","kv"},{"where",new Dictionary<string,object>{{"key","hak.auth.v1"}}}},null)["rows"];
  if(rows.Count!=1)return null;
  try{return Json.Deserialize<Dictionary<string,object>>(Convert.ToString(rows[0]["val"]));}catch{return null;}
 }
 static void AuthRecordGuard(HakDb db,DbSession ses,object opsObj){
  if(ses.Role==null||ses.Full)return;
  var ops=opsObj as System.Collections.IList;if(ops==null)return;
  foreach(var o in ops){
   var op=o as Dictionary<string,object>;
   if(op==null||!String.Equals(Get(op,"table","") as string,"kv",StringComparison.Ordinal))continue;
   var kind=Get(op,"op","") as string;
   if(kind=="clear")throw new HakDbException("scope","Chỉ quản trị chính được xóa toàn bộ kv.");
   if(kind=="del"&&!op.ContainsKey("key"))throw new HakDbException("scope","Xóa kv theo điều kiện cần quản trị chính.");
   if(!String.Equals(KvKeyOf(op),"hak.auth.v1",StringComparison.Ordinal))continue;
   if(kind=="del")throw new HakDbException("scope","Chỉ quản trị chính được xóa hồ sơ tài khoản.");
   if(kind!="put")continue;
   var row=Get(op,"row",null) as Dictionary<string,object>;var nv=row!=null?Get(row,"val",null) as string:null;
   var old=AuthRecordOf(db);
   if(old==null)continue; /* chưa có hồ sơ: không có quản trị chính để bảo vệ */
   Dictionary<string,object> neu=null;try{neu=Json.Deserialize<Dictionary<string,object>>(nv);}catch{}
   if(neu==null)throw new HakDbException("scope","Hồ sơ tài khoản không hợp lệ.");
   var pid=Get(old,"profileId",null) as string;
   Func<Dictionary<string,object>,Dictionary<string,object>> primaryOf=a=>{var us=Get(a,"users",null) as System.Collections.IList;if(us==null||pid==null)return null;foreach(var u in us){var ud=u as Dictionary<string,object>;if(ud!=null&&String.Equals(Get(ud,"id",null) as string,pid,StringComparison.Ordinal))return ud;}return null;};
   var po=primaryOf(old);var pn=primaryOf(neu);
   /* L6b: danh sách công ty của trạm (station.cos) quyết định phạm vi mọi tài khoản khi đồng bộ; chỉ quản trị chính được đổi. */
   Func<Dictionary<string,object>,string> cosOf=a=>{var st=Get(a,"station",null) as Dictionary<string,object>;return st==null?"":CanonJson(Get(st,"cos",null));};
   if(cosOf(old)!=cosOf(neu))throw new HakDbException("scope","Chỉ quản trị chính được đổi danh sách công ty của trạm.");
   /* L6c: hồ sơ do quản trị phụ ghi phải còn hợp lệ về cấu trúc, nếu không sẽ làm nghẽn mọi lần đồng bộ (và thu hồi quyền) về sau. */
   if(!String.Equals(Get(neu,"mode",null) as string,"account",StringComparison.Ordinal))throw new HakDbException("scope","Hồ sơ tài khoản phải ở chế độ account.");
   var nus=Get(neu,"users",null) as System.Collections.IList;if(nus==null||nus.Count==0)throw new HakDbException("scope","Hồ sơ tài khoản thiếu danh sách người dùng.");
   /* Chỉ kiểm cấu trúc với tài khoản MỚI hoặc ĐÃ ĐỔI so với hồ sơ đã lưu (hồ sơ đối chiếu); tài khoản cũ giữ nguyên không bị kiểm lại để không chặn dữ liệu cũ. */
   var oldCanon=new Dictionary<string,string>(StringComparer.Ordinal);
   var olus=Get(old,"users",null) as System.Collections.IList;
   if(olus!=null)foreach(var oi in olus){var od=oi as Dictionary<string,object>;var oid=od==null?null:Get(od,"id",null) as string;if(oid!=null&&!oldCanon.ContainsKey(oid))oldCanon[oid]=CanonJson(od);}
   var ids=new HashSet<string>(StringComparer.Ordinal);var names=new HashSet<string>(StringComparer.Ordinal);
   foreach(var item in nus){ /* lượt 1: tên của tài khoản GIỮ NGUYÊN vẫn tính để tài khoản mới/đổi không trùng tên với chúng */
    var u0=item as Dictionary<string,object>;var id0=u0==null?null:Get(u0,"id",null) as string;string pc0;
    if(id0!=null&&oldCanon.TryGetValue(id0,out pc0)&&pc0==CanonJson(u0))names.Add(((Get(u0,"username",null) as string)??"").Trim().ToLowerInvariant());
   }
   foreach(var item in nus){
    var ud=item as Dictionary<string,object>;if(ud==null)throw new HakDbException("scope","Hồ sơ tài khoản có người dùng không hợp lệ.");
    var uid=Get(ud,"id",null) as string;
    if(String.IsNullOrWhiteSpace(uid)||!ids.Add(uid))throw new HakDbException("scope","Hồ sơ tài khoản có mã người dùng trống hoặc trùng.");
    string prevCanon;if(oldCanon.TryGetValue(uid,out prevCanon)&&prevCanon==CanonJson(ud))continue;
    var un=((Get(ud,"username",null) as string)??"").Trim().ToLowerInvariant();var ur=ud.ContainsKey("role")?Get(ud,"role",null) as string:"admin";
    var us=Get(ud,"salt",null) as string;var uh=Get(ud,"hash",null) as string;
    if(uid.Length>128||uid.IndexOf('|')>=0||!System.Text.RegularExpressions.Regex.IsMatch(un,@"^[a-z0-9._-]{2,32}\z")||(ur!="admin"&&ur!="entry"&&ur!="view")||us==null||us.Length<8||us.Length>256||uh==null||!System.Text.RegularExpressions.Regex.IsMatch(uh,@"^[0-9a-f]{64}\z")||!names.Add(un))
     throw new HakDbException("scope","Hồ sơ tài khoản có người dùng mới hoặc đã đổi sai cấu trúc, trùng tên.");
   }

   if(!String.Equals(Get(neu,"profileId",null) as string,pid,StringComparison.Ordinal)||(po!=null&&(pn==null||CanonJson(po)!=CanonJson(pn))))
    throw new HakDbException("scope","Chỉ quản trị chính được đổi hồ sơ của quản trị chính.");
  }
 }
 static bool TouchesAuthRecord(object opsObj){
  var ops=opsObj as System.Collections.IList;
  if(ops==null)return false;
  foreach(var o in ops){var op=o as Dictionary<string,object>;if(op!=null&&String.Equals(Get(op,"table","") as string,"kv",StringComparison.Ordinal)&&String.Equals(KvKeyOf(op),"hak.auth.v1",StringComparison.Ordinal))return true;}
  return false;
 }
 static string KvKeyOf(Dictionary<string,object> op){
  var kind=Get(op,"op","") as string;
  if(kind=="put"||kind=="append"){var row=Get(op,"row",null) as Dictionary<string,object>;return row!=null?Get(row,"key",null) as string:null;}
  var key=Get(op,"key",null);
  var keyed=key as Dictionary<string,object>;
  return keyed!=null?Get(keyed,"key",null) as string:key as string;
 }
 static readonly string[] AuthSecretFields=new[]{"iter","alg","kdf"};
 static void StripAuthSecrets(object node){
  var d=node as Dictionary<string,object>;
  if(d!=null){
   // Giữ nguyên hình dạng hợp lệ (muối khác rỗng, băm 64 ký tự hex) để giao diện vẫn nạp được danh sách tài khoản; giá trị thật không rời khỏi máy chủ.
   foreach(var f in AuthSecretFields)d.Remove(f);
   if(d.ContainsKey("hash")||d.ContainsKey("salt")||d.ContainsKey("iter")){d["salt"]="redacted";d["hash"]=new String('0',64);}
   foreach(var v in d.Values.ToList())StripAuthSecrets(v);return;}
  var l=node as System.Collections.IList;
  if(l!=null)foreach(var v in l)StripAuthSecrets(v);
 }
 /* H3: phiên chưa đăng nhập (đã ghi danh native) và phiên không phải quản trị không được đọc băm mật khẩu/muối/mã khôi phục trong hak.auth.v1. */
 // L1: đọc kv bằng cols hẹp (không có 'key') không được tránh bị che băm mật khẩu: máy chủ luôn lấy thêm cột key.
 static void EnsureKeyCol(Dictionary<string,object> data){
  if(!String.Equals(Get(data,"table","") as string,"kv",StringComparison.Ordinal))return;
  var cols=Get(data,"cols",null) as System.Collections.IList;
  if(cols==null)return;
  foreach(var c in cols)if(String.Equals(c as string,"key",StringComparison.Ordinal))return;
  var l=new List<object>();foreach(var c in cols)l.Add(c);l.Add("key");data["cols"]=l.ToArray();
 }
 static void RedactAuthRows(List<Dictionary<string,object>> rows){
  foreach(var r in rows){
   if(!r.ContainsKey("key")||!String.Equals(Convert.ToString(r["key"]),"hak.auth.v1",StringComparison.Ordinal)||!r.ContainsKey("val"))continue;
   try{var o=Json.Deserialize<Dictionary<string,object>>(Convert.ToString(r["val"]));if(o==null)continue;StripAuthSecrets(o);o.Remove("rec");r["val"]=Json.Serialize(o);}
   catch{r["val"]="{}";}
  }
 }
 // True when the write must be refused: bootstrap sessions are limited to allow-listed kv keys;
 // changing the account record (hak.auth.v1) needs a native administrator.
 /* Bảng hệ thống/dùng chung (quyết định chủ sở hữu 2.28.0):
    - quarantine = SYSTEM_INTERNAL: phiên không phải quản trị chính không đọc được; chỉ ghi dòng dẫn xuất source='catalog' (xóa theo where {source:'catalog'}, đặt id 'catalog|...') đi kèm lần lưu khối Danh mục trong CÙNG giao dịch;
    - bkls_templates = SHARED_REFERENCE: ai có quyền báo cáo đều xem/chọn được; tải lên, thay thế, xóa chỉ với quyền templates.manage (vai trò quản trị). Kiểm tại lớp tin cậy, không chỉ ẩn nút. */
 static bool SystemTablesForbidden(DbSession ses,string path,Dictionary<string,object> data){
  if(ses==null||ses.Role==null||ses.Bootstrap)return false;
  if(path=="/db/query"){return !ses.Full&&String.Equals(Get(data,"table","") as string,"quarantine",StringComparison.Ordinal);}
  if(path!="/db/tx")return false;
  var ops=Get(data,"ops",null) as System.Collections.IList;if(ops==null)return false;
  bool templateAdmin=NativeCan(new NativePrincipal(new NativeAccount{Role=ses.Role}),"templates.manage");
  bool catalogPut=false;foreach(var o in ops){var op=o as Dictionary<string,object>;if(op!=null&&String.Equals(Get(op,"table","") as string,"kv",StringComparison.Ordinal)&&String.Equals(Get(op,"op","") as string,"put",StringComparison.Ordinal)&&String.Equals(KvKeyOf(op),"hak.catalog.v1",StringComparison.Ordinal))catalogPut=true;}
  foreach(var o in ops){
   var op=o as Dictionary<string,object>;if(op==null)continue;
   var table=Get(op,"table","") as string;var kind=Get(op,"op","") as string;
   if(String.Equals(table,"bkls_templates",StringComparison.Ordinal)&&kind!="guard"&&!templateAdmin)return true;
   if(String.Equals(table,"quarantine",StringComparison.Ordinal)&&!ses.Full){
    if(kind=="guard")return true;
    if(!catalogPut)return true;
    if(kind=="put"){var row=Get(op,"row",null) as Dictionary<string,object>;if(row==null||!String.Equals(Get(row,"source","") as string,"catalog",StringComparison.Ordinal)||!((Get(row,"id","") as string)??"").StartsWith("catalog|",StringComparison.Ordinal))return true;}
    else if(kind=="del"){var w=Get(op,"where",null) as Dictionary<string,object>;if(op.ContainsKey("key")||w==null||w.Count!=1||!String.Equals(Get(w,"source","") as string,"catalog",StringComparison.Ordinal))return true;}
    else return true;
   }
  }
  return false;
 }
 static bool CanConfigureSync(DbSession ses){
  return ses!=null&&ses.Full&&ses.Role!=null&&NativeCan(new NativePrincipal(new NativeAccount{Role=ses.Role}),"config.paths");
 }
 static bool TxForbidden(DbSession ses,object opsObj){
  var ops=opsObj as System.Collections.IList;
  if(ops==null)return false;
  bool admin=ses.Role!=null&&NativeCan(new NativePrincipal(new NativeAccount{Role=ses.Role}),"users.manage");
  foreach(var o in ops){
   var op=o as Dictionary<string,object>;
   if(op==null)return true;
   bool kv=String.Equals(Get(op,"table","") as string,"kv",StringComparison.Ordinal);
   string kind=Get(op,"op","") as string;
   if(ses.Role!=null&&String.Equals(Get(op,"table","") as string,"audit_log",StringComparison.Ordinal)&&kind!="append")return true;
   if(ses.Role!=null&&kv&&!CanConfigureSync(ses)&&(kind=="clear"||(kind=="del"&&String.IsNullOrEmpty(KvKeyOf(op)))||(KvKeyOf(op)??"").StartsWith("hak.gsync.",StringComparison.Ordinal)))return true;
   if(ses.Bootstrap){
    if(!kv||(kind!="put"&&kind!="del")||!BootstrapKey(KvKeyOf(op),true))return true;
    if(NativeAccounts.Value.Enrolled()&&AdminOnlyKv(KvKeyOf(op)))return true; // đã ghi danh native: khóa quản trị chỉ ghi bằng phiên quản trị đã đăng nhập
   }else if(ses.Role!=null&&kv&&!admin&&(kind=="clear"||(kind!="guard"&&String.IsNullOrEmpty(KvKeyOf(op)))||String.Equals(KvKeyOf(op),"hak.auth.v1",StringComparison.Ordinal)||AdminOnlyKv(KvKeyOf(op))))return true;
  }
  return false;
 }
 internal static string PasswordHex(byte[] bytes){return BitConverter.ToString(bytes).Replace("-","").ToLowerInvariant();}
 internal static bool VerifyPasswordRecord(string secret,string salt,string hash,string alg,int iterations){
  if(secret==null||String.IsNullOrEmpty(salt)||salt.Length>256||secret.Length>4096||hash==null||!System.Text.RegularExpressions.Regex.IsMatch(hash,@"^[0-9a-f]{64}\z"))return false;
  string actual;
  if(alg=="p2"){
   if(iterations!=210000)return false;
   using(var kdf=new System.Security.Cryptography.Rfc2898DeriveBytes(secret,Encoding.UTF8.GetBytes(salt),iterations,System.Security.Cryptography.HashAlgorithmName.SHA256))actual=PasswordHex(kdf.GetBytes(32));
  }else if(String.IsNullOrEmpty(alg)){
   if(iterations!=0)return false;
   using(var sha=System.Security.Cryptography.SHA256.Create()){
    actual=PasswordHex(sha.ComputeHash(Encoding.UTF8.GetBytes(salt+":"+secret)));
    for(int i=0;i<2000;i++)actual=PasswordHex(sha.ComputeHash(Encoding.UTF8.GetBytes(actual+salt)));
   }
  }else return false;
  int diff=0;for(int i=0;i<64;i++)diff|=actual[i]^hash[i];return diff==0;
 }
 // Process-local global throttle: does not trust renderer account names or timestamps.
 // Hold the gate across verification so concurrent requests cannot exceed the attempt budget.
 internal sealed class LoginThrottle {
  readonly object gate=new object();
  readonly System.Diagnostics.Stopwatch clock=System.Diagnostics.Stopwatch.StartNew();
  readonly Func<long> elapsed;
  int failures=0;long blockedUntil=0;
  internal LoginThrottle(){elapsed=()=>clock.ElapsedMilliseconds;}
  private LoginThrottle(Func<long> testClock){elapsed=testClock;}
  internal bool Attempt(Func<bool> verify,out bool blocked){
   lock(gate){
    long now=elapsed();
    if(blockedUntil>now){blocked=true;return false;}
    if(blockedUntil!=0){blockedUntil=0;failures=0;}
    blocked=false;
    if(verify()){failures=0;return true;}
    if(++failures>=5)blockedUntil=elapsed()+30000;
    return false;
   }
  }
  internal static bool SelfTest(){
   long now=0;int calls=0;bool blocked;var t=new LoginThrottle(()=>now);
   Func<bool> bad=()=>{calls++;return false;};
   Func<bool> good=()=>{calls++;return true;};
   for(int i=0;i<5;i++)if(t.Attempt(bad,out blocked)||blocked)return false;
   if(t.Attempt(good,out blocked)||!blocked||calls!=5)return false;
   now=29999;if(t.Attempt(good,out blocked)||!blocked||calls!=5)return false;
   now=30000;if(!t.Attempt(good,out blocked)||blocked||calls!=6)return false;
   for(int i=0;i<4;i++)if(t.Attempt(bad,out blocked)||blocked)return false;
   if(!t.Attempt(good,out blocked)||blocked)return false;
   if(t.Attempt(bad,out blocked)||blocked)return false;
   return t.Attempt(good,out blocked)&&!blocked;
  }
 }
 // Validate a native account snapshot before accepting it into a trusted store.
 // This validator alone does not establish the provenance of a snapshot.
 public sealed class NativeAccount {
  public string Id,Username,Role,Salt,Hash,Alg;
  public int Iter;
  public bool Disabled;
  // Companies this account may use; provisioned only inside the DPAPI store. Null = identity only (no data access).
  public List<string> Companies;
 }
 internal static bool ValidNativeAccounts(IList<NativeAccount> users,string primaryId){
  if(users==null||users.Count<1||users.Count>50||String.IsNullOrWhiteSpace(primaryId))return false;
  var ids=new HashSet<string>(StringComparer.Ordinal);
  var names=new HashSet<string>(StringComparer.OrdinalIgnoreCase);
  bool primary=false;
  foreach(var u in users){
   if(u==null||String.IsNullOrWhiteSpace(u.Id)||u.Id.Length>128||!ids.Add(u.Id))return false;
   if(u.Username==null||!System.Text.RegularExpressions.Regex.IsMatch(u.Username,@"^[a-z0-9._-]{2,32}\z")||!names.Add(u.Username))return false;
   if(u.Role!="admin"&&u.Role!="entry"&&u.Role!="view")return false;
   if(u.Salt==null||u.Salt.Length<8||u.Salt.Length>256||u.Hash==null||!System.Text.RegularExpressions.Regex.IsMatch(u.Hash,@"^[0-9a-f]{64}\z"))return false;
   if(u.Alg=="p2"){if(u.Iter!=210000)return false;}else if(!String.IsNullOrEmpty(u.Alg)||u.Iter!=0)return false;
   if(u.Companies!=null){
    if(u.Companies.Count>100)return false;
    var seenCompany=new HashSet<string>(StringComparer.Ordinal);
    foreach(var c in u.Companies)if(String.IsNullOrWhiteSpace(c)||c!=c.Trim()||c.Length>64||!System.Text.RegularExpressions.Regex.IsMatch(c,@"^[A-Za-z0-9._-]{1,64}\z")||!seenCompany.Add(c))return false;
   }
   if(u.Id==primaryId){if(u.Disabled||u.Role!="admin")return false;primary=true;}
  }
  return primary;
 }
 // HTTP login may read this DPAPI store. Only a trusted enrollment flow can provision it.
 public sealed class CredentialSnapshot {
  public int Version {get;set;}
  public string PrimaryId {get;set;}
  public List<NativeAccount> Users {get;set;}
 }
 static readonly byte[] CredentialEntropy=Encoding.UTF8.GetBytes("HAK_XUATHANG/native-credentials/v1");
 static byte[] ReadCredentialCipher(string file){
  if(!File.Exists(file)||(File.GetAttributes(file)&FileAttributes.ReparsePoint)!=0)
   throw new InvalidDataException("Kho tai khoan native khong hop le.");
  using(var input=File.OpenRead(file)){
   if(input.Length<1||input.Length>1024*1024)throw new InvalidDataException("Kho tai khoan native khong hop le.");
   using(var reader=new BinaryReader(input))return reader.ReadBytes((int)input.Length);
  }
 }
 // A session is valid only while its own account record (role, companies, password, state) is unchanged; other accounts keep their sessions.
 internal static string AccountRevision(NativeAccount a,bool primary){
  var text=String.Join("|",new[]{a.Id,a.Username,a.Role,a.Disabled?"1":"0",a.Salt,a.Hash,a.Alg??"",a.Iter.ToString(),primary?"1":"0",a.Companies==null?"":String.Join(",",a.Companies.OrderBy(x=>x,StringComparer.Ordinal))});
  using(var sha=SHA256.Create())return PasswordHex(sha.ComputeHash(Encoding.UTF8.GetBytes(text)));
 }
 static readonly object RevisionCacheGate=new object();
 static string revisionCacheFile,revisionCacheCipher;static Dictionary<string,string> revisionCache;
 static Dictionary<string,string> AccountRevisions(string file){
  var cipherRevision=CipherRevision(ReadCredentialCipher(file));
  lock(RevisionCacheGate)if(revisionCache!=null&&revisionCacheFile==file&&revisionCacheCipher==cipherRevision)return revisionCache;
  string revision;var snapshot=ReadCredentialStore(file,out revision);
  var map=new Dictionary<string,string>(StringComparer.Ordinal);
  foreach(var u in snapshot.Users)if(!u.Disabled)map[u.Id]=AccountRevision(u,String.Equals(u.Id,snapshot.PrimaryId,StringComparison.Ordinal));
  lock(RevisionCacheGate){revisionCacheFile=file;revisionCacheCipher=revision;revisionCache=map;}
  return map;
 }
 static string CipherRevision(byte[] cipher){using(var sha=SHA256.Create())return PasswordHex(sha.ComputeHash(cipher));}
 internal static CredentialSnapshot ReadCredentialStore(string file){string ignored;return ReadCredentialStore(file,out ignored);}
 static CredentialSnapshot ReadCredentialStore(string file,out string revision){
  var cipher=ReadCredentialCipher(file);
  revision=CipherRevision(cipher);
  var raw=ProtectedData.Unprotect(cipher,CredentialEntropy,DataProtectionScope.CurrentUser);
  try{
   var snapshot=new JavaScriptSerializer().Deserialize<CredentialSnapshot>(Encoding.UTF8.GetString(raw));
   if(snapshot==null||snapshot.Version!=1||!ValidNativeAccounts(snapshot.Users,snapshot.PrimaryId))throw new InvalidDataException("Kho tai khoan native khong hop le.");
   return snapshot;
  }finally{Array.Clear(raw,0,raw.Length);}
 }
 internal static void ReplaceCredentialStore(string file,CredentialSnapshot snapshot){
  if(snapshot==null||snapshot.Version!=1||!ValidNativeAccounts(snapshot.Users,snapshot.PrimaryId))throw new InvalidDataException("Cau truc tai khoan khong hop le.");
  byte[] raw=Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(snapshot));
  try{
   var encrypted=System.Security.Cryptography.ProtectedData.Protect(raw,CredentialEntropy,System.Security.Cryptography.DataProtectionScope.CurrentUser);
   var temp=file+"."+Guid.NewGuid().ToString("N")+".tmp";
   try{
    using(var stream=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){stream.Write(encrypted,0,encrypted.Length);stream.Flush(true);}
    File.Replace(temp,file,null); // atomic: readers see the old or the new store, never a partial one
   }finally{if(File.Exists(temp))File.Delete(temp);}
  }finally{Array.Clear(raw,0,raw.Length);}
 }
 internal static void CreateCredentialStore(string file,CredentialSnapshot snapshot){
  if(snapshot==null||snapshot.Version!=1||!ValidNativeAccounts(snapshot.Users,snapshot.PrimaryId))throw new InvalidDataException("Cau truc tai khoan khong hop le.");
  byte[] raw=Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(snapshot));
  try{
   var encrypted=System.Security.Cryptography.ProtectedData.Protect(raw,CredentialEntropy,System.Security.Cryptography.DataProtectionScope.CurrentUser);
   Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(file)));
   var temp=file+"."+Guid.NewGuid().ToString("N")+".tmp";
   try{
    using(var stream=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){stream.Write(encrypted,0,encrypted.Length);stream.Flush(true);}
    File.Move(temp,file); // create only: never silently overwrite existing credentials
   }finally{if(File.Exists(temp))File.Delete(temp);}
  }finally{Array.Clear(raw,0,raw.Length);}
 }
 // Login identity and role come exclusively from a validated native credential snapshot.
 internal sealed class NativePrincipal {
  internal readonly string Id,Username,Role,CredentialRevision;
  internal readonly List<string> Companies;
  internal bool Primary;
  internal NativePrincipal(NativeAccount a,string revision=null){Id=a.Id;Username=a.Username;Role=a.Role;CredentialRevision=revision;Companies=a.Companies==null?null:new List<string>(a.Companies);}
 }
 // Persistent throttle for the isolated native login core. A durable state is
 // enrolled explicitly; a missing/corrupt state is not a fresh installation.
 public sealed class NativeLockoutState {
  public int Version {get;set;}
  public int Failures {get;set;}
  public long BlockedUntil {get;set;}
  public long LastSeen {get;set;}
  public Dictionary<string,NativeLockoutBucket> Accounts {get;set;}
 }
 public sealed class NativeLockoutBucket {
  public int Failures {get;set;}
  public long BlockedUntil {get;set;}
  public long LastAttempt {get;set;}
 }
 internal sealed class PersistentLoginThrottle {
  readonly string file;
  readonly byte[] entropy;
  readonly Func<long> utc;
  internal PersistentLoginThrottle(string path):this(path,()=>DateTime.UtcNow.Ticks){}
  private PersistentLoginThrottle(string path,Func<long> clock){
   file=Path.GetFullPath(path);utc=clock;
   entropy=Encoding.UTF8.GetBytes("HAK_XUATHANG/native-lockout/v1/"+file.ToUpperInvariant());
  }
  NativeLockoutState Read(){
   var info=new FileInfo(file);
   if(!info.Exists||info.Length<1||info.Length>65536)throw new InvalidDataException("Native lockout unavailable.");
   var raw=System.Security.Cryptography.ProtectedData.Unprotect(File.ReadAllBytes(file),entropy,System.Security.Cryptography.DataProtectionScope.CurrentUser);
   try{
    var s=new JavaScriptSerializer().Deserialize<NativeLockoutState>(Encoding.UTF8.GetString(raw));
    if(s==null||s.LastSeen<1||s.LastSeen>DateTime.MaxValue.Ticks||
       (s.Version!=1&&s.Version!=2)||!ValidBucket(s.Failures,s.BlockedUntil)||
       (s.Version==1?s.Accounts!=null:
        s.Accounts==null||s.Accounts.Count>100||s.Accounts.Any(x=>x.Key.Length!=64||x.Value==null||
         x.Value.LastAttempt<1||x.Value.LastAttempt>s.LastSeen||!ValidBucket(x.Value.Failures,x.Value.BlockedUntil))))
     throw new InvalidDataException("Invalid native lockout.");
    return s;
   }finally{Array.Clear(raw,0,raw.Length);}
  }
  static bool ValidBucket(int count,long until){
   return count>=0&&count<=5&&(count==5?until>0&&until<=DateTime.MaxValue.Ticks:until==0);
  }
  void Write(NativeLockoutState s,bool create){
   var raw=Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(s));
   string temp=file+"."+Guid.NewGuid().ToString("N")+".tmp";
   try{
    var bytes=System.Security.Cryptography.ProtectedData.Protect(raw,entropy,System.Security.Cryptography.DataProtectionScope.CurrentUser);
    using(var stream=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){stream.Write(bytes,0,bytes.Length);stream.Flush(true);}
    if(create)File.Move(temp,file);else File.Replace(temp,file,null);
   }finally{Array.Clear(raw,0,raw.Length);if(File.Exists(temp))File.Delete(temp);}
  }
  // OS file lock serializes all instances that share the state, including restart.
  /* L10: trong cùng tiến trình các luồng xếp hàng bằng khóa bộ nhớ; giữa các tiến trình thử lại khi tệp khóa đang bị giữ (không báo lỗi 503 khi đăng nhập đồng thời). */
  static readonly object lockGate=new object();
  T Locked<T>(Func<T> action){
   lock(lockGate){
    var deadline=DateTime.UtcNow.AddSeconds(20);
    while(true){
     FileStream guard=null;
     try{guard=new FileStream(file+".lock",FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None);}
     catch(IOException){if(DateTime.UtcNow>deadline)throw;Thread.Sleep(40);continue;}
     using(guard)return action();
    }
   }
  }
  internal void Enroll(){Locked(()=>{Write(new NativeLockoutState{Version=2,LastSeen=utc(),Accounts=new Dictionary<string,NativeLockoutBucket>()},true);return true;});}
  internal int RetryAfterSeconds(string username){
   string key=Sha256Hex(Encoding.UTF8.GetBytes(username??""));
   return Locked(()=>{
    var s=Read();long now=utc();
    if(now<s.LastSeen)throw new InvalidDataException("Native lockout clock rollback.");
    var bucket=s.Version==2&&s.Accounts.ContainsKey(key)?s.Accounts[key]:null;
    long until=s.BlockedUntil>now?s.BlockedUntil:bucket==null?0:bucket.BlockedUntil;
    if(until<=now)return 0;
    long ticks=until-now;
    return (int)Math.Max(1,Math.Ceiling(ticks/(double)TimeSpan.TicksPerSecond));
   });
  }
  internal bool Attempt(string username,Func<bool> verify,out bool blocked){
   string key=Sha256Hex(Encoding.UTF8.GetBytes(username??""));
   bool denied=false;
   bool ok=Locked(()=>{
    var s=Read();long now=utc();
    if(now<s.LastSeen)throw new InvalidDataException("Native lockout clock rollback.");
    s.LastSeen=now;
    if(s.Version==1){s.Version=2;s.Accounts=new Dictionary<string,NativeLockoutBucket>();}
    // Legacy state has no account identity. Honor an existing cooldown and transfer any remaining attempts once.
    if(s.BlockedUntil>now){denied=true;Write(s,false);return false;}
    int legacy=s.BlockedUntil==0?s.Failures:0;
    s.BlockedUntil=0;s.Failures=0;
    foreach(var expired in s.Accounts.Where(x=>x.Value.BlockedUntil!=0?x.Value.BlockedUntil<=now:
      now-x.Value.LastAttempt>=TimeSpan.FromHours(1).Ticks).Select(x=>x.Key).ToList())
     s.Accounts.Remove(expired);
    NativeLockoutBucket bucket;
    if(!s.Accounts.TryGetValue(key,out bucket)){
     if(s.Accounts.Count>=100){denied=true;Write(s,false);return false;}
     bucket=new NativeLockoutBucket{Failures=legacy};s.Accounts.Add(key,bucket);
    }
    if(bucket.BlockedUntil>now){denied=true;Write(s,false);return false;}
    // Reserve a failure before verification: interruption cannot reset attempts.
    bucket.LastAttempt=now;
    if(++bucket.Failures>=5){bucket.Failures=5;bucket.BlockedUntil=checked(now+TimeSpan.FromSeconds(30).Ticks);}
    Write(s,false);
    if(!verify())return false;
    s.Accounts.Remove(key);Write(s,false);return true;
   });
   blocked=denied;return ok;
  }
  internal static bool SelfTest(){
   string dir=Path.Combine(Path.GetTempPath(),"hak-throttle-"+Guid.NewGuid().ToString("N"));
   Directory.CreateDirectory(dir);
   try{
    string file=Path.Combine(dir,"lockout.bin");long now=DateTime.UtcNow.Ticks;bool blocked;
    var t=new PersistentLoginThrottle(file,()=>now);
    t.Write(new NativeLockoutState{Version=1,LastSeen=now,Failures=2},true);
    for(int i=0;i<3;i++)if(t.Attempt("entry",()=>false,out blocked)||blocked)return false;
    t=new PersistentLoginThrottle(file,()=>now);
    if(t.Attempt("entry",()=>true,out blocked)||!blocked||t.RetryAfterSeconds("entry")!=30)return false;
    now+=TimeSpan.FromSeconds(7).Ticks;
    if(t.RetryAfterSeconds("entry")!=23)return false;
    if(!t.Attempt("owner",()=>true,out blocked)||blocked)return false;
    now+=TimeSpan.FromSeconds(30).Ticks;
    if(!t.Attempt("entry",()=>true,out blocked)||blocked)return false;
    now--;try{t.Attempt("entry",()=>true,out blocked);return false;}catch(InvalidDataException){}
    now++;File.WriteAllText(file,"invalid");
    try{t.Attempt("entry",()=>true,out blocked);return false;}catch(CryptographicException){}
    File.Delete(file);
    try{t.Attempt("entry",()=>true,out blocked);return false;}catch(InvalidDataException){}
    return true;
   }finally{Directory.Delete(dir,true);}
  }
 }
 internal sealed class NativeLoginCore {
  readonly string file;
  readonly PersistentLoginThrottle throttle;
  internal NativeLoginCore(string credentialFile){file=credentialFile;throttle=new PersistentLoginThrottle(credentialFile+".lockout");}
  internal NativePrincipal Login(string username,string secret,out bool blocked){int ignored;return Login(username,secret,out blocked,out ignored);}
  internal NativePrincipal Login(string username,string secret,out bool blocked,out int retryAfterSec){
   NativePrincipal principal=null;
   string revision;var snapshot=ReadCredentialStore(file,out revision);
   var name=(username??"").Trim().ToLowerInvariant();
   var account=snapshot.Users.FirstOrDefault(u=>u.Username==name);
   bool ok=throttle.Attempt(account==null?"":name,()=>{
    if(account==null||account.Disabled){
     VerifyPasswordRecord(secret,"hak-dummy-salt-v1",new string('0',64),"p2",210000);
     return false;
    }
    if(!VerifyPasswordRecord(secret,account.Salt,account.Hash,account.Alg,account.Iter))return false;
    bool primary=String.Equals(account.Id,snapshot.PrimaryId,StringComparison.Ordinal);principal=new NativePrincipal(account,AccountRevision(account,primary));principal.Primary=primary;return true;
   },out blocked);
   retryAfterSec=blocked?throttle.RetryAfterSeconds(account==null?"":name):0;
   return ok?principal:null;
  }
 }
 // Account sessions establish identity only until company membership is provisioned in a trusted store.
 sealed class NativeAccountRoutes {
  const string Prefix="native.";
  readonly string file;
  readonly NativeLoginCore login;
  readonly NativeSessionRegistry sessions=new NativeSessionRegistry();
  readonly NativeLicenseRegistry licenses;
  internal NativeAccountRoutes(string credentialFile){file=credentialFile;login=new NativeLoginCore(file);licenses=new NativeLicenseRegistry(Path.Combine(Path.GetDirectoryName(Path.GetFullPath(credentialFile)),"native-licenses.bin"));}
  static long NowSeconds(){return (long)(DateTime.UtcNow-new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc)).TotalSeconds;}
  // The installed application uses the production key. The fixture key is compiled into the QA helper only.
  static string LicensePublicKey(){
#if HAK_QA_BUILD
   if(Environment.GetEnvironmentVariable("HAK_NATIVE_TEST_FIXTURE")=="1"){var t=Environment.GetEnvironmentVariable("HAK_TEST_LICENSE_PUBKEY");if(!String.IsNullOrEmpty(t))return t;}
#endif
   return LicenseV4.ProductionPublicKey;
  }
  static bool RegistryProblem(Exception e){return e is IOException||e is InvalidDataException||e is UnauthorizedAccessException||e is CryptographicException||e is InvalidOperationException||e is ArgumentException||e is FormatException;}
  // Companies the account may use once the native licence registry is applied. Registry present = only licensed companies; unreadable registry = none (fail closed).
  List<string> EffectiveCompanies(List<string> accountCompanies){
   if(accountCompanies==null||accountCompanies.Count==0)return accountCompanies;
   LicenseState state;
   try{state=licenses.Load();}catch(Exception e){if(!RegistryProblem(e))throw;return new List<string>();}
   if(state==null||state.Entries.Count==0)return accountCompanies;
   return accountCompanies.Where(c=>state.Entries.Any(x=>String.Equals(x.CompanyId,c,StringComparison.Ordinal))).ToList();
  }
  static object Account(NativePrincipal p){return new{id=p.Id,username=p.Username,role=p.Role,primary=p.Primary};}
  Dictionary<string,object> Result(string session,NativePrincipal p,NativeCompanyContext c){
   return new Dictionary<string,object>{{"session",session},{"account",Account(p)},{"company",c==null?null:c.Active},{"companies",c==null?new List<string>():c.ReadScope(true)}};
  }
  bool StillValid(string id,NativePrincipal account){
   try{
    string current;
    if(AccountRevisions(file).TryGetValue(account.Id,out current)&&String.Equals(account.CredentialRevision,current,StringComparison.Ordinal))return true;
   }catch(Exception e){
    if(!(e is IOException||e is InvalidDataException||e is UnauthorizedAccessException||e is CryptographicException))throw;
   }
   sessions.Close(id);return false;
  }
  internal bool Enrolled(){return File.Exists(file);}
  static readonly object EnrollGate=new object();
  static int enrollFailures;static DateTime enrollBlockedUntil=DateTime.MinValue;
  static string JsText(Dictionary<string,object> d,string k){return Get(d,k,null) as string;}
  static Dictionary<string,object> KvJson(HakDb db,string key){
   var rows=(List<Dictionary<string,object>>)db.Query(new Dictionary<string,object>{{"table","kv"},{"where",new Dictionary<string,object>{{"key",key}}}},null)["rows"];
   if(rows.Count!=1)return null;
   try{return new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(Convert.ToString(rows[0]["val"]));}catch(Exception e){if(e is ArgumentException||e is InvalidOperationException)return null;throw;}
  }
  // Maps the application's account record to native accounts. Never raises a role; users that cannot be mapped are reported.
  static List<NativeAccount> MapJsAccounts(Dictionary<string,object> auth,List<string> companies,out int blocked){
   blocked=0;
   var list=new List<NativeAccount>();
   var users=auth==null?null:Get(auth,"users",null) as System.Collections.IList;
   if(users==null)return null;
   foreach(var item in users){
    var u=item as Dictionary<string,object>;
    if(u==null){blocked++;continue;}
    bool disabled=Get(u,"disabled",false) is bool&&(bool)Get(u,"disabled",false);
    var role=u.ContainsKey("role")?JsText(u,"role"):"admin"; // same default as HAK.Permissions.roleOf
    var name=(JsText(u,"username")??"").Trim().ToLowerInvariant();
    int iter=0;object it=Get(u,"iter",null);if(it!=null)try{iter=Convert.ToInt32(it);}catch(Exception){iter=-1;}
    var a=new NativeAccount{Id=JsText(u,"id"),Username=name,Role=role,Salt=JsText(u,"salt"),Hash=JsText(u,"hash"),Alg=JsText(u,"alg"),Iter=iter,Disabled=disabled,Companies=new List<string>(companies)};
    list.Add(a);
   }
   return list;
  }
  static bool PlausibleAccount(NativeAccount a){
   if(a==null||String.IsNullOrWhiteSpace(a.Id)||a.Id.Length>128)return false;
   if(a.Username==null||!System.Text.RegularExpressions.Regex.IsMatch(a.Username,@"^[a-z0-9._-]{2,32}\z"))return false;
   if(a.Role!="admin"&&a.Role!="entry"&&a.Role!="view")return false;
   if(a.Salt==null||a.Salt.Length<8||a.Salt.Length>256||a.Hash==null||!System.Text.RegularExpressions.Regex.IsMatch(a.Hash,@"^[0-9a-f]{64}\z"))return false;
   return a.Alg=="p2"?a.Iter==210000:String.IsNullOrEmpty(a.Alg)&&a.Iter==0;
  }
  // M4: danh sách công ty chỉ lấy từ dữ liệu tin cậy đã lưu trong cơ sở dữ liệu (phạm vi máy trạm của bản ghi tài khoản, rồi cấu hình công ty); danh sách do trình duyệt gửi kèm yêu cầu bị bỏ qua.
  List<string> EnrollCompanies(Dictionary<string,object> auth,Func<HakDb> openDb){
   var station=Get(auth,"station",null) as Dictionary<string,object>;
   var source=station!=null?Get(station,"cos",null) as System.Collections.IList:null;
   if(source==null||source.Count==0){
    source=null;
    try{
     var cfg=openDb==null?null:KvJson(openDb(),"hak.config.v1");
     var list=cfg!=null?Get(cfg,"companies",null) as System.Collections.IList:null;
     if(list!=null){var ids=new System.Collections.ArrayList();foreach(var c in list){var d=c as Dictionary<string,object>;var cid=d!=null?Get(d,"id",null) as string:null;if(!String.IsNullOrWhiteSpace(cid))ids.Add(cid);}source=ids;}
    }catch(Exception){source=null;}
   }
   var result=new List<string>();
   if(source==null)return result;
   foreach(var c in source){var id=c as string;if(!String.IsNullOrWhiteSpace(id)&&id==id.Trim()&&id.Length<=64&&!result.Contains(id))result.Add(id);if(result.Count>100)break;}
   return result;
  }
  // One-time creation of the native store from the application's accounts. The caller must prove the password of an active administrator.
  internal object Enroll(Dictionary<string,object> data,Func<HakDb> openDb,string dbFile,out int code){
   var user=data==null?null:Get(data,"username",null) as string;
   var password=data==null?null:Get(data,"password",null) as string;
   if(data==null||String.IsNullOrWhiteSpace(user)||user.Length>64||String.IsNullOrEmpty(password)||password.Length>256){code=400;return DbErr("bad-request","Yêu cầu không hợp lệ.",null);}
   lock(EnrollGate){
    if(enrollBlockedUntil>DateTime.UtcNow){code=429;return DbErr("rate","Thử lại sau ít giây.",null);}
    if(File.Exists(file)){code=409;return DbErr("conflict","Kho tài khoản native đã được thiết lập.",null);}
    if(!File.Exists(dbFile)){code=422;return DbErr("no-accounts","Chưa có tài khoản để chuyển sang kho native.",null);}
    var auth=KvJson(openDb(),"hak.auth.v1");
    if(auth==null||!Object.Equals(Get(auth,"v",null),2)||!String.Equals(JsText(auth,"mode"),"account",StringComparison.Ordinal)){code=422;return DbErr("no-accounts","Chưa có tài khoản để chuyển sang kho native.",null);}
    var companies=EnrollCompanies(auth,openDb);
    if(companies.Count==0){code=422;return DbErr("no-companies","Chưa có danh sách công ty cho tài khoản.",null);}
    int blocked;var mapped=MapJsAccounts(auth,companies,out blocked);
    if(mapped==null||mapped.Count==0){code=422;return DbErr("no-accounts","Chưa có tài khoản để chuyển sang kho native.",null);}
    var active=new List<NativeAccount>();
    foreach(var a in mapped){
     if(a.Disabled){a.Companies=new List<string>(companies);if(PlausibleAccount(a))active.Add(a);continue;}
     if(!PlausibleAccount(a)){code=422;return DbErr("migrate-incompatible","Có tài khoản chưa chuyển được sang kho native (tên đăng nhập, vai trò hoặc mật khẩu cũ). Dữ liệu được giữ nguyên.",null);}
     active.Add(a);
    }
    var caller=active.FirstOrDefault(a=>a.Username==user.Trim().ToLowerInvariant()&&!a.Disabled&&a.Role=="admin");
    if(caller==null||!VerifyPasswordRecord(password,caller.Salt,caller.Hash,caller.Alg,caller.Iter)){
     if(++enrollFailures>=5){enrollFailures=0;enrollBlockedUntil=DateTime.UtcNow.AddSeconds(30);}
     code=401;return Deny(out code);
    }
    enrollFailures=0;
    // The lockout state goes first and may already exist from an interrupted run; the store is created last (create-only, atomic),
    // so an interruption never leaves a store without its lockout state.
    try{new PersistentLoginThrottle(file+".lockout").Enroll();}catch(IOException){}
    try{CreateCredentialStore(file,new CredentialSnapshot{Version=1,PrimaryId=caller.Id,Users=active});}
    catch(IOException){code=409;return DbErr("conflict","Kho tài khoản native đã được thiết lập.",null);}
    code=200;return new Dictionary<string,object>{{"ok",true},{"accounts",active.Count}};
   }
  }
  // Rebuilds the native store from the application's account record. Only a native administrator may call it;
  // every other session is revoked and the caller receives a fresh session.
  internal object Sync(string token,Func<HakDb> openDb,out int code,bool keepCaller=false){
   if(String.IsNullOrEmpty(token)||!token.StartsWith(Prefix,StringComparison.Ordinal)||token.Length!=Prefix.Length+64)return Deny(out code);
   string id=token.Substring(Prefix.Length);
   var account=sessions.Resolve(id);
   if(account==null||!StillValid(id,account))return Deny(out code);
   var context=sessions.ContextOf(id);
   if(context==null||!NativeCan(account,"users.manage")){code=403;return DbErr("scope","Chỉ quản trị mới đồng bộ tài khoản.",null);}
   lock(EnrollGate){
    var auth=KvJson(openDb(),"hak.auth.v1");
    string revision;var current=ReadCredentialStore(file,out revision);
    if(auth==null||!String.Equals(JsText(auth,"mode"),"account",StringComparison.Ordinal)){code=422;return DbErr("no-accounts","Không đọc được danh sách tài khoản.",null);}
    var companies=account.Companies!=null?new List<string>(account.Companies):new List<string>();
    var station=Get(auth,"station",null) as Dictionary<string,object>;
    var stationCos=station!=null?Get(station,"cos",null) as System.Collections.IList:null;
    if(stationCos!=null&&stationCos.Count>0)companies=EnrollCompanies(auth,openDb);
    int blocked;var mapped=MapJsAccounts(auth,companies,out blocked);
    if(mapped==null||mapped.Count==0||mapped.Any(a=>!PlausibleAccount(a))){code=422;return DbErr("migrate-incompatible","Có tài khoản chưa chuyển được sang kho native; kho cũ được giữ nguyên.",null);}
    // never widen a company list or raise a role beyond the JS record; keep an existing account's list when it is narrower
    foreach(var a in mapped){var old=current.Users.FirstOrDefault(x=>x.Id==a.Id);if(old!=null&&old.Companies!=null&&old.Companies.Count>0)a.Companies=old.Companies.Where(c=>companies.Contains(c)).ToList();}
    // M1: chỉ quản trị chính được thay đổi thông tin đăng nhập của quản trị chính; quản trị phụ không đổi được băm, muối hay tên đăng nhập của họ qua đồng bộ.
    if(!account.Primary){var pOld=current.Users.FirstOrDefault(x=>x.Id==current.PrimaryId);var pNew=mapped.FirstOrDefault(x=>x.Id==current.PrimaryId);
     if(pOld!=null&&(pNew==null||pNew.Hash!=pOld.Hash||pNew.Salt!=pOld.Salt||pNew.Username!=pOld.Username||pNew.Alg!=pOld.Alg||pNew.Iter!=pOld.Iter)){code=403;return DbErr("scope","Chỉ quản trị chính được đổi thông tin đăng nhập của quản trị chính; kho cũ được giữ nguyên.",null);}}
    var snapshot=new CredentialSnapshot{Version=1,PrimaryId=current.PrimaryId,Users=mapped};
    if(!ValidNativeAccounts(snapshot.Users,snapshot.PrimaryId)){code=409;return DbErr("last-admin","Danh sách tài khoản sẽ làm mất quản trị chính; kho cũ được giữ nguyên.",null);}
    var me=mapped.FirstOrDefault(a=>a.Id==account.Id&&!a.Disabled&&a.Role=="admin");
    if(me==null){code=409;return DbErr("last-admin","Tài khoản đang đăng nhập không còn là quản trị; kho cũ được giữ nguyên.",null);}
    ReplaceCredentialStore(file,snapshot);
    if(keepCaller){code=200;return null;} // M3: đồng bộ tự động sau khi quản trị ghi hồ sơ tài khoản; phiên của tài khoản có bản ghi đổi tự chết theo bản sửa đổi, phiên người gọi giữ nguyên
    sessions.Close(id); // the caller receives a fresh session; other accounts keep theirs unless their own record changed
    var refreshed=new NativePrincipal(me,AccountRevision(me,account.Primary));refreshed.Primary=account.Primary;
    var newContext=new NativeCompanyContext(refreshed.Companies!=null&&refreshed.Companies.Count>0?refreshed.Companies:new List<string>{context.Active},context.Active);
    code=200;return Result(Prefix+sessions.IssueOwned(refreshed,newContext),refreshed,newContext);
   }
  }
  // Register / renew a licence. The native layer verifies the HAK V4 signatures, request binding, expiry and company data itself;
  // nothing the renderer says about the licence is trusted. Needs an administrator session plus the account password again (step-up).
  // M2: nhập lại mật khẩu (step-up) cho thao tác đổi nguồn dữ liệu; HAKDocs tự xác minh với kho DPAPI, không tin trình duyệt.
  internal bool StepUp(string username,string password,out int code,out object err){
   code=200;err=null;
   if(String.IsNullOrEmpty(username)||String.IsNullOrEmpty(password)||password.Length>256){code=400;err=DbErr("bad-request","Cần nhập lại mật khẩu để xác nhận thao tác này.",null);return false;}
   lock(EnrollGate){
    try{bool blocked;int retryAfterSec;var verified=login.Login(username,password,out blocked,out retryAfterSec);if(blocked){code=429;err=LoginLocked(retryAfterSec);return false;}if(verified!=null)return true;code=401;err=DbErr("wrong-password","Mật khẩu xác nhận không đúng.",null);return false;}
    catch(Exception e){if(!RegistryProblem(e))throw;code=503;err=DbErr("native-auth-unavailable","Đăng nhập native chưa khả dụng.",null);return false;}
   }
  }
  static object LoginLocked(int retryAfterSec){
   int seconds=Math.Max(1,retryAfterSec);
   return DbErr("locked","Tài khoản đang tạm khóa do nhập sai mật khẩu nhiều lần. Vui lòng thử lại sau "+seconds+" giây.",new Dictionary<string,object>{{"retryAfter",seconds}});
  }
  static bool LicenseInScope(NativePrincipal account,string company,string active=null){
   return account.Primary||(account.Companies!=null&&account.Companies.Count>0?account.Companies.Contains(company):company==active);
  }
  internal object RegisterLicense(string token,Dictionary<string,object> data,out int code){
   if(String.IsNullOrEmpty(token)||!token.StartsWith(Prefix,StringComparison.Ordinal)||token.Length!=Prefix.Length+64)return Deny(out code);
   string id=token.Substring(Prefix.Length);
   var account=sessions.Resolve(id);
   if(account==null||!StillValid(id,account))return Deny(out code);
   if(!NativeCan(account,"license.update")){code=403;return DbErr("scope","Chỉ quản trị mới đăng ký giấy phép.",null);}
   var allowed=new HashSet<string>(new[]{"wire","code","setup","x","d","companyId","password","tax"});
   if(data==null||data.Keys.Any(k=>!allowed.Contains(k))){code=400;return DbErr("bad-request","Yêu cầu đăng ký giấy phép không hợp lệ.",null);}
   Func<string,string> text=k=>Get(data,k,null) as string;
   var companyId=text("companyId");
   var password=text("password");
   string setupText=text("setup");
   if(setupText==null&&Get(data,"setup",null) is Dictionary<string,object>)setupText=new JavaScriptSerializer().Serialize(Get(data,"setup",null));
   if(String.IsNullOrEmpty(text("wire"))||String.IsNullOrEmpty(text("code"))||setupText==null||String.IsNullOrEmpty(text("x"))||String.IsNullOrEmpty(text("d"))||String.IsNullOrEmpty(password)||password.Length>256||
      companyId==null||!System.Text.RegularExpressions.Regex.IsMatch(companyId,@"^[A-Za-z0-9._-]{1,64}$")){code=400;return DbErr("bad-request","Yêu cầu đăng ký giấy phép không hợp lệ.",null);}
   if(!LicenseInScope(account,companyId)){code=403;return DbErr("scope","Công ty không thuộc phạm vi tài khoản.",null);}
   lock(EnrollGate){
    NativePrincipal verified;
    try{bool blocked;int retryAfterSec;verified=login.Login(account.Username,password,out blocked,out retryAfterSec);if(blocked){code=429;return LoginLocked(retryAfterSec);}}
    catch(Exception e){if(!RegistryProblem(e))throw;code=503;return DbErr("native-auth-unavailable","Đăng nhập native chưa khả dụng.",null);}
    if(verified==null||!String.Equals(verified.Id,account.Id,StringComparison.Ordinal)){code=401;return DbErr("wrong-password","Mật khẩu xác nhận không đúng.",null);}
    LicenseState state;
    try{state=licenses.Load();}catch(Exception e){if(!RegistryProblem(e))throw;code=503;return DbErr("license-unavailable","Không đọc được sổ giấy phép.",null);}
    if(!account.Primary&&(state==null||!state.Entries.Any(e=>e.CompanyId==companyId))){code=403;return DbErr("scope","Quản trị phụ chỉ được gia hạn giấy phép đã đăng ký trong phạm vi của mình.",null);}
    long now=NowSeconds();
    var r=LicenseV4.Open(LicensePublicKey(),text("wire"),text("code"),setupText,text("x"),text("d"),now,state==null?null:state.InstallationId,text("tax"));
    if(r.Reason.Length>0){code=422;return DbErr("license-invalid",r.Reason,null);}
    LicenseState saved;string problem;
    try{problem=licenses.Register(r,companyId,now,out saved);}
    catch(Exception e){if(!RegistryProblem(e))throw;code=503;return DbErr("license-unavailable","Không ghi được sổ giấy phép; sổ cũ được giữ nguyên.",null);}
    if(problem.Length>0){code=409;return DbErr("license-conflict",problem,null);}
    code=200;return new Dictionary<string,object>{{"ok",true},{"tax",r.Tax},{"companyId",companyId},{"expiresAt",r.ExpiresAt},{"installationId",saved.InstallationId}};
   }
  }
  internal object LicenseStatus(string token,out int code){
   if(String.IsNullOrEmpty(token)||!token.StartsWith(Prefix,StringComparison.Ordinal)||token.Length!=Prefix.Length+64)return Deny(out code);
   string id=token.Substring(Prefix.Length);
   var account=sessions.Resolve(id);
   if(account==null||!StillValid(id,account))return Deny(out code);
   LicenseState state;
   try{state=licenses.Load();}catch(Exception e){if(!RegistryProblem(e))throw;code=503;return DbErr("license-unavailable","Không đọc được sổ giấy phép.",null);}
   long now=NowSeconds();
   var entries=new List<object>();
   var context=sessions.ContextOf(id);
   if(state!=null)foreach(var e in state.Entries.Where(e=>LicenseInScope(account,e.CompanyId,context==null?null:context.Active)))entries.Add(new Dictionary<string,object>{{"companyId",e.CompanyId},{"tax",e.Tax},{"name",e.Name},{"expiresAt",e.ExpiresAt},{"state",licenses.StateOf(state,e.CompanyId,now)}});
   code=200;return new Dictionary<string,object>{{"enforced",state!=null&&state.Entries.Count>0},{"installationId",state==null?null:state.InstallationId},{"entries",entries}};
  }
  static void PasswordFault(string point){
   // Compile fault injection only into the QA helper.
#if HAK_QA_BUILD
   if(Environment.GetEnvironmentVariable("HAK_NATIVE_TEST_FIXTURE")!="1")return;
   var fault=Environment.GetEnvironmentVariable("HAK_TEST_FAULT_PASSWORD");
   if(fault==point)throw new IOException("Injected fault: "+point);
   if(fault=="crash-"+point)Environment.Exit(99);
#endif
  }
  static void SetPasswordRecord(NativeAccount a,string password){
   var saltBytes=new byte[16];
   using(var rng=RandomNumberGenerator.Create())rng.GetBytes(saltBytes);
   a.Salt=Convert.ToBase64String(saltBytes).TrimEnd('=').Replace('+','-').Replace('/','_');
   using(var kdf=new Rfc2898DeriveBytes(password,Encoding.UTF8.GetBytes(a.Salt),210000,HashAlgorithmName.SHA256))a.Hash=PasswordHex(kdf.GetBytes(32));
   a.Alg="p2";a.Iter=210000;
  }
  // Keeps the application's account record in step with the native store (the native store is authoritative).
  static void MirrorPassword(HakDb db,NativeAccount a){
   var auth=KvJson(db,"hak.auth.v1");
   var users=auth==null?null:Get(auth,"users",null) as System.Collections.IList;
   if(users==null)return;
   bool changed=false;
   foreach(var item in users){
    var u=item as Dictionary<string,object>;
    if(u==null||!String.Equals(JsText(u,"id"),a.Id,StringComparison.Ordinal))continue;
    u["salt"]=a.Salt;u["hash"]=a.Hash;u["alg"]="p2";u["iter"]=210000;u["stamp"]=NewDbSessionId().Substring(0,24);changed=true;
   }
   if(!changed)return;
   var row=new Dictionary<string,object>{{"key","hak.auth.v1"},{"val",new JavaScriptSerializer().Serialize(auth)},{"updated_at",(long)(DateTime.UtcNow-new DateTime(1970,1,1,0,0,0,DateTimeKind.Utc)).TotalMilliseconds}};
   db.Tx(new object[]{new Dictionary<string,object>{{"op","put"},{"table","kv"},{"row",row}}},null);
  }
  // A signed-in user changes only their own password. Role, companies and every other account stay exactly as they are.
  internal object ChangePassword(string token,Dictionary<string,object> data,Func<HakDb> openDb,out int code){
   if(String.IsNullOrEmpty(token)||!token.StartsWith(Prefix,StringComparison.Ordinal)||token.Length!=Prefix.Length+64)return Deny(out code);
   string id=token.Substring(Prefix.Length);
   var account=sessions.Resolve(id);
   if(account==null||!StillValid(id,account))return Deny(out code);
   var current=data==null?null:Get(data,"current",null) as string;
   var next=data==null?null:Get(data,"next",null) as string;
   if(data==null||data.Count!=2||String.IsNullOrEmpty(current)||current.Length>256||next==null){code=400;return DbErr("bad-request","Yêu cầu đổi mật khẩu không hợp lệ.",null);}
   if(next.Length<8||next.Length>256){code=400;return DbErr("weak-password","Mật khẩu mới phải có từ 8 đến 256 ký tự.",null);}
   if(String.Equals(next,current,StringComparison.Ordinal)){code=400;return DbErr("weak-password","Mật khẩu mới phải khác mật khẩu hiện tại.",null);}
   lock(EnrollGate){
    NativePrincipal verified;
    try{bool blocked;int retryAfterSec;verified=login.Login(account.Username,current,out blocked,out retryAfterSec);if(blocked){code=429;return LoginLocked(retryAfterSec);}}
    catch(Exception e){
     if(!(e is IOException||e is InvalidDataException||e is UnauthorizedAccessException||e is CryptographicException||e is InvalidOperationException))throw;
     code=503;return DbErr("native-auth-unavailable","Đăng nhập native chưa khả dụng. Hãy kiểm tra cấu hình bản cài.",null);
    }
    if(verified==null||!String.Equals(verified.Id,account.Id,StringComparison.Ordinal)){code=401;return DbErr("wrong-password","Mật khẩu hiện tại không đúng.",null);}
    string revision;var snapshot=ReadCredentialStore(file,out revision);
    var user=snapshot.Users.FirstOrDefault(u=>String.Equals(u.Id,account.Id,StringComparison.Ordinal)&&!u.Disabled);
    if(user==null)return Deny(out code);
    PasswordFault("before-write");
    SetPasswordRecord(user,next);
    ReplaceCredentialStore(file,snapshot); // atomic; on failure the old password stays valid
    sessions.RevokeAccount(account.Id);
    PasswordFault("after-store");
    try{MirrorPassword(openDb(),user);}catch(Exception){/* the native store is authoritative; the next sync repairs the mirror */}
    code=200;return new Dictionary<string,object>{{"ok",true},{"relogin",true}};
   }
  }
  static int OwnedCode(HakDbException e){return e.Code=="conflict"||e.Code=="fk"||e.Code=="unique"?409:e.Code=="scope"?403:e.Code=="bad-request"?400:500;}
  // Maps a native session onto the legacy data endpoints. Reads span the companies the account
  // may use; writes are limited to the active company. Role permissions are enforced here.
  internal DbSession DataSession(string token,string path,object opsObj,out int code,out object err){
   err=null;
   if(String.IsNullOrEmpty(token)||!token.StartsWith(Prefix,StringComparison.Ordinal)||token.Length!=Prefix.Length+64){err=Deny(out code);return null;}
   string id=token.Substring(Prefix.Length);
   var account=sessions.Resolve(id);
   if(account==null||!StillValid(id,account)){err=Deny(out code);return null;}
   var context=sessions.ContextOf(id);
   if(context==null){code=403;err=DbErr("scope","Tài khoản chưa được cấp công ty.",null);return null;}
   bool write=path=="/db/tx"&&!PreferenceOnly(opsObj); // personal UI preferences need only a signed-in account
   bool denialOnly=write&&DenialAuditOnly(opsObj)&&!NativeCan(account,"biz.write"); // chỉ vai trò thực sự bị từ chối ghi mới dùng đường tối thiểu này
   string permission=write&&!denialOnly||path=="/ocr"?"biz.write":path=="/db/backup"?"backup.run":"report.read";
   if(!NativeCan(account,permission)){DenialAudit.Last=new[]{account.Username,context.Active,account.Role,permission};code=403;err=DbErr("scope","Vai trò của tài khoản không cho phép thao tác này.",null);return null;}
   // Licence registry (verified natively): effective scope = licence ∩ account companies ∩ role ∩ active company. Unreadable registry fails closed.
   LicenseState lic;
   try{lic=licenses.Load();}
   catch(Exception e){
    if(!RegistryProblem(e))throw;
    if(path=="/db/check"||(path=="/db/backup"&&account.Primary)){code=200;return new DbSession{Scope=new List<string>(),Full=account.Primary,User=account.Username,Role=account.Role,Exp=DateTime.UtcNow.AddMinutes(1)};}
    code=503;err=DbErr("license-unavailable","Không đọc được sổ giấy phép; dữ liệu được giữ nguyên. Hãy kiểm tra bản cài.",null);return null;
   }
   long now=NowSeconds();
   bool enforced=lic!=null&&lic.Entries.Count>0;
   string licenseState=licenses.StateOf(lic,context.Active,now);
   if(enforced&&licenseState=="unlicensed"){code=403;err=DbErr("license-missing","Công ty đang làm việc chưa có giấy phép hợp lệ.",null);return null;}
   if((write&&!denialOnly||path=="/ocr")&&(licenseState=="expired"||licenseState=="clock")){code=403;err=DbErr("license-expired",licenseState=="clock"?"Đồng hồ máy bị lùi so với lần ghi nhận trước; tạm chặn ghi nghiệp vụ.":"Giấy phép của công ty đã hết hạn: chỉ xem, xuất và sao lưu.",null);return null;}
   code=200;
   // Writes stay in the active company for everyone. Reads: the install administrator (primary) sees every licensed company; others only their licensed companies.
   List<string> licensed=enforced?lic.Entries.Select(x=>x.CompanyId).ToList():null;
   List<string> readScope=context.ReadScope(true);
   if(licensed!=null)readScope=readScope.Where(c=>licensed.Contains(c)).ToList();
   List<string> scope=write?new List<string>{context.Active}:account.Primary?licensed:readScope;
   return new DbSession{Scope=scope,Full=account.Primary,User=account.Username,Role=account.Role,ActiveCompany=context.Active,AccountId=account.Id,Companies=account.Companies==null?null:new List<string>(account.Companies),Exp=DateTime.UtcNow.AddMinutes(1)};
  }
  // Data access of a native session. Ownership comes only from the session's trusted context.
  internal object Owned(string kind,string token,Dictionary<string,object> data,Func<HakDb> openDb,out int code){
   if(String.IsNullOrEmpty(token)||!token.StartsWith(Prefix,StringComparison.Ordinal)||token.Length!=Prefix.Length+64)return Deny(out code);
   string id=token.Substring(Prefix.Length);
   var account=sessions.Resolve(id);
   if(account==null||!StillValid(id,account))return Deny(out code);
   if(sessions.ContextOf(id)==null){code=403;return DbErr("scope","Tài khoản chưa được cấp công ty.",null);}
   if(data==null){code=400;return DbErr("bad-request","Yêu cầu không hợp lệ.",null);}
   // M6: cùng cổng giấy phép với /db/query và /db/tx: công ty chưa có giấy phép bị chặn; hết hạn hoặc đồng hồ lùi thì chỉ cho đọc.
   {
    LicenseState lic;
    try{lic=licenses.Load();}
    catch(Exception e){if(!RegistryProblem(e))throw;code=503;return DbErr("license-unavailable","Không đọc được sổ giấy phép; dữ liệu được giữ nguyên. Hãy kiểm tra bản cài.",null);}
    bool enforced=lic!=null&&lic.Entries.Count>0;
    string ls=licenses.StateOf(lic,sessions.ContextOf(id).Active,NowSeconds());
    if(enforced&&ls=="unlicensed"){code=403;return DbErr("license-missing","Công ty đang làm việc chưa có giấy phép hợp lệ.",null);}
    if(kind!="query"&&(ls=="expired"||ls=="clock")){code=403;return DbErr("license-expired",ls=="clock"?"Đồng hồ máy bị lùi so với lần ghi nhận trước; tạm chặn ghi nghiệp vụ.":"Giấy phép của công ty đã hết hạn: chỉ xem, xuất và sao lưu.",null);}
   }
   try{
    var db=openDb();
    object result=kind=="query"?(object)sessions.QueryOwned(id,db,data):new Dictionary<string,object>{{"results",sessions.TxOwned(id,db,Get(data,"ops",null))}};
    code=200;return result;
   }catch(UnauthorizedAccessException){code=403;return DbErr("scope","Phiên hoặc quyền không cho phép thao tác này.",null);}
   catch(HakDbException e){code=OwnedCode(e);return DbErr(e.Code,HidePaths(e.Message),e.Extra);}
   catch(KeyNotFoundException){code=400;return DbErr("bad-request","Yêu cầu thiếu trường bắt buộc.",null);}
   catch(InvalidCastException){code=400;return DbErr("bad-request","Yêu cầu sai kiểu dữ liệu.",null);}
  }
  static object Deny(out int code){code=401;return DbErr("native-auth","Thông tin đăng nhập hoặc phiên không hợp lệ.",null);}
  internal object Dispatch(string method,string path,string token,Dictionary<string,object> data,out int code){
   if(path!="/db/native/login"&&path!="/db/native/session"&&path!="/db/native/logout"&&path!="/db/native/switch"){
    code=404;return DbErr("not-found","Không có điểm cuối này.",null);
   }
   if(method!=(path=="/db/native/session"?"GET":"POST")){
    code=405;return DbErr("method","Phương thức không hỗ trợ.",null);
   }
   if(path=="/db/native/login"){
    var user=data==null?null:Get(data,"username",null) as string;
    var password=data==null?null:Get(data,"password",null) as string;
    bool hasCompany=data!=null&&data.ContainsKey("company");
    var wantCompany=hasCompany?Get(data,"company",null) as string:null;
    if(data==null||data.Count!=(hasCompany?3:2)||(hasCompany&&String.IsNullOrWhiteSpace(wantCompany))||String.IsNullOrWhiteSpace(user)||user.Length>64||String.IsNullOrEmpty(password)||password.Length>256){
     code=400;return DbErr("bad-request","Yêu cầu đăng nhập không hợp lệ.",null);
    }
    try{
     bool blocked;int retryAfterSec;
     var principal=login.Login(user,password,out blocked,out retryAfterSec);
     if(blocked){code=429;return LoginLocked(retryAfterSec);}
     if(principal==null)return Deny(out code);
     // Ignore any supplied session. Security context begins at successful native login.
     var effective=EffectiveCompanies(principal.Companies);
     if(effective!=null&&effective.Count>0){
      NativeCompanyContext context;
      try{context=new NativeCompanyContext(effective,hasCompany?wantCompany:effective[0]);}
      catch(UnauthorizedAccessException){code=403;return DbErr("scope","Công ty không được phép cho tài khoản này hoặc chưa có giấy phép hợp lệ.",null);}
      code=200;return Result(Prefix+sessions.IssueOwned(principal,context),principal,context);
     }
     if(hasCompany){code=403;return DbErr("scope","Tài khoản chưa được cấp công ty hoặc công ty chưa có giấy phép hợp lệ.",null);}
     code=200;return Result(Prefix+sessions.Issue(principal),principal,null);
    }catch(Exception e){
     if(!(e is IOException||e is InvalidDataException||e is UnauthorizedAccessException||e is CryptographicException||e is InvalidOperationException))throw;
     code=503;return DbErr("native-auth-unavailable","Đăng nhập native chưa khả dụng. Hãy kiểm tra cấu hình bản cài.",null);
    }
   }
   if(String.IsNullOrEmpty(token)||!token.StartsWith(Prefix,StringComparison.Ordinal)||token.Length!=Prefix.Length+64)return Deny(out code);
   string id=token.Substring(Prefix.Length);
   if(path=="/db/native/logout"){
    sessions.Close(id);code=200;return new{ok=true};
   }
   var account=sessions.Resolve(id);
   if(account==null)return Deny(out code);
   if(!StillValid(id,account))return Deny(out code);
   if(path=="/db/native/switch"){
    var next=data==null||data.Count!=1?null:Get(data,"company",null) as string;
    if(String.IsNullOrWhiteSpace(next)){code=400;return DbErr("bad-request","Yêu cầu đổi công ty không hợp lệ.",null);}
    try{
     string token2=Prefix+sessions.SwitchOwned(id,next);
     code=200;return Result(token2,account,sessions.ContextOf(token2.Substring(Prefix.Length)));
    }catch(UnauthorizedAccessException){code=403;return DbErr("scope","Công ty không được phép hoặc phiên chưa gắn công ty.",null);}
   }
   code=200;
   var current=sessions.ContextOf(id);
   var info=Result(null,account,current);info.Remove("session");return info;
  }
  internal static bool SelfTest(){
   string dir=Path.Combine(Path.GetTempPath(),"hak-native-route-"+Guid.NewGuid().ToString("N"));
   string file=Path.Combine(dir,"accounts.bin");
   try{
    const string secret="synthetic-native-route-only",salt="abcdefghijklmnop";
    var data=new Dictionary<string,object>{{"username","reader"},{"password",secret}};
    var routes=new NativeAccountRoutes(file);int code;
    routes.Dispatch("POST","/db/native/login",null,data,out code);if(code!=503||Directory.Exists(dir))return false;
    string hash;
    using(var kdf=new Rfc2898DeriveBytes(secret,Encoding.UTF8.GetBytes(salt),210000,HashAlgorithmName.SHA256))hash=PasswordHex(kdf.GetBytes(32));
    var admin=new NativeAccount{Id="a",Username="admin",Role="admin",Salt=salt,Hash=hash,Alg="p2",Iter=210000};
    var reader=new NativeAccount{Id="r",Username="reader",Role="view",Salt=salt,Hash=hash,Alg="p2",Iter=210000};
    var store=new CredentialSnapshot{Version=1,PrimaryId="a",Users=new List<NativeAccount>{admin,reader}};
    CreateCredentialStore(file,store);
    new PersistentLoginThrottle(file+".lockout").Enroll();
    var json=new JavaScriptSerializer();
    var response=routes.Dispatch("POST","/db/native/login",null,data,out code);
    var result=(Dictionary<string,object>)json.DeserializeObject(json.Serialize(response));
    if(code!=200||!result.ContainsKey("session")||(string)((Dictionary<string,object>)result["account"])["role"]!="view")return false;
    var token=(string)result["session"];
    routes.Dispatch("GET","/db/native/session",token.Substring(Prefix.Length),null,out code);if(code!=401)return false;
    routes.Dispatch("POST","/db/native/query",token,null,out code);if(code!=404)return false;
    routes.Dispatch("GET","/db/native/session",token,null,out code);if(code!=200)return false;
    routes.Dispatch("POST","/db/native/logout",token,null,out code);if(code!=200)return false;
    routes.Dispatch("GET","/db/native/session",token,null,out code);if(code!=401)return false;
    data["role"]="admin";routes.Dispatch("POST","/db/native/login",null,data,out code);if(code!=400)return false;
    data.Remove("role");response=routes.Dispatch("POST","/db/native/login",null,data,out code);
    result=(Dictionary<string,object>)json.DeserializeObject(json.Serialize(response));
    if(code!=200)return false;
    token=(string)result["session"];
    var lockSession=routes.Dispatch("POST","/db/native/login",null,new Dictionary<string,object>{{"username","reader"},{"password",secret}},out code);
    if(code!=200)return false;
    var lockToken=(string)((Dictionary<string,object>)lockSession)["session"];
    var badLogin=new Dictionary<string,object>{{"username","reader"},{"password","wrong-password"}};
    for(int i=0;i<5;i++){routes.Dispatch("POST","/db/native/login",null,badLogin,out code);if(code!=401)return false;}
    var change=routes.ChangePassword(lockToken,new Dictionary<string,object>{{"current","wrong-password"},{"next","new-secret-123"}},()=>null,out code);
    var locked=(Dictionary<string,object>)json.DeserializeObject(json.Serialize(change));
    var lockedError=(Dictionary<string,object>)locked["error"];
    int retry; if(code!=429||!Int32.TryParse(Convert.ToString(lockedError["retryAfter"]),out retry)||retry<1||retry>30)return false;
    response=routes.Dispatch("POST","/db/native/login",null,badLogin,out code);
    result=(Dictionary<string,object>)json.DeserializeObject(json.Serialize(response));
    var loginError=(Dictionary<string,object>)result["error"];
    int loginRetry;if(code!=429||!Int32.TryParse(Convert.ToString(loginError["retryAfter"]),out loginRetry)||loginRetry<1||loginRetry>30)return false;
    File.Delete(file);reader.Disabled=true;CreateCredentialStore(file,store);
    routes.Dispatch("GET","/db/native/session",token,null,out code);return code==401;
   }finally{if(Directory.Exists(dir))Directory.Delete(dir,true);}
  }
 }
 // Isolated authenticated-session registry. Legacy /db/session does not use this registry.
 internal sealed class NativeSessionRegistry {
  sealed class Entry {internal NativePrincipal Principal;internal NativeCompanyContext Context;internal long Expires;}
  readonly object gate=new object();
  readonly Dictionary<string,Entry> sessions=new Dictionary<string,Entry>(StringComparer.Ordinal);
  readonly Stopwatch clock=Stopwatch.StartNew();
  readonly Func<long> elapsed;
  const long Lifetime=8L*60*60*1000;
  internal NativeSessionRegistry(){elapsed=()=>clock.ElapsedMilliseconds;}
  private NativeSessionRegistry(Func<long> testClock){elapsed=testClock;}
  void Prune(long now){foreach(var k in sessions.Where(x=>x.Value.Expires<=now).Select(x=>x.Key).ToArray())sessions.Remove(k);}
  internal string Issue(NativePrincipal principal){return IssueCore(principal,null);}
  internal string IssueOwned(NativePrincipal principal,NativeCompanyContext trustedContext){
   if(trustedContext==null)throw new ArgumentNullException("trustedContext");
   return IssueCore(principal,trustedContext);
  }
  string IssueCore(NativePrincipal principal,NativeCompanyContext context){
   if(principal==null)throw new ArgumentNullException("principal");
   lock(gate){
    long now=elapsed();Prune(now);
    if(sessions.Count>=256)throw new InvalidOperationException("Native session capacity exceeded.");
    string id;do{id=NewDbSessionId();}while(sessions.ContainsKey(id));
    sessions.Add(id,new Entry{Principal=principal,Context=context,Expires=now+Lifetime});return id;
   }
  }
  internal void Clear(){lock(gate)sessions.Clear();}
  internal NativeCompanyContext ContextOf(string id){
   if(String.IsNullOrEmpty(id))return null;
   lock(gate){Prune(elapsed());Entry e;return sessions.TryGetValue(id,out e)?e.Context:null;}
  }
  internal NativePrincipal Resolve(string id){
   if(String.IsNullOrEmpty(id))return null;
   lock(gate){Prune(elapsed());Entry e;return sessions.TryGetValue(id,out e)?e.Principal:null;}
  }
  // Hold the same gate across synchronous DB work so revoke/switch and writes
  // cannot interleave. Context is assigned by trusted native code, never HTTP.
  internal T ExecuteOwned<T>(string id,string permission,Func<NativeCompanyContext,T> action){
   lock(gate){
    Prune(elapsed());Entry e;
    if(String.IsNullOrEmpty(id)||!sessions.TryGetValue(id,out e)||e.Context==null||
       !NativeCan(e.Principal,permission)||NativeNeedsStepUp(permission))
     throw new UnauthorizedAccessException("Native session or permission denied.");
    return action(e.Context);
   }
  }
  internal Dictionary<string,object> QueryOwned(string id,HakDb db,Dictionary<string,object> q){
   return ExecuteOwned(id,"report.read",context=>db.QueryOwned(q,context.ReadScope(false)));
  }
  internal List<Dictionary<string,object>> TxOwned(string id,HakDb db,object ops){
   return ExecuteOwned(id,"biz.write",context=>db.TxOwned(ops,context.Active));
  }
  internal string SwitchOwned(string id,string active){
   lock(gate){
    Prune(elapsed());Entry e;
    if(String.IsNullOrEmpty(id)||!sessions.TryGetValue(id,out e)||e.Context==null)
     throw new UnauthorizedAccessException("Native session required.");
    var next=e.Context.Switch(active);
    string token;do{token=NewDbSessionId();}while(sessions.ContainsKey(token));
    sessions.Add(token,new Entry{Principal=e.Principal,Context=next,Expires=e.Expires});
    sessions.Remove(id);return token;
   }
  }
  internal void Close(string id){if(id!=null)lock(gate)sessions.Remove(id);}
  internal void RevokeAccount(string accountId){
   lock(gate){foreach(var k in sessions.Where(x=>x.Value.Principal.Id==accountId).Select(x=>x.Key).ToArray())sessions.Remove(k);}
  }
  internal static bool SelfTest(){
   long now=0;var s=new NativeSessionRegistry(()=>now);
   var a=new NativePrincipal(new NativeAccount{Id="a",Username="admin",Role="admin"});
   var b=new NativePrincipal(new NativeAccount{Id="b",Username="viewer",Role="view"});
   string x=s.Issue(a),y=s.Issue(b),z=s.Issue(a);
   if(x==y||x==z||!System.Text.RegularExpressions.Regex.IsMatch(x,@"^[0-9a-f]{64}\z"))return false;
   if(s.Resolve(x)!=a||s.Resolve(y)!=b||s.Resolve("invalid")!=null)return false;
   s.Close(x);if(s.Resolve(x)!=null||s.Resolve(z)!=a)return false;
   s.RevokeAccount("a");if(s.Resolve(z)!=null||s.Resolve(y)!=b)return false;
   now=Lifetime-1;if(s.Resolve(y)!=b)return false;
   now=Lifetime;if(s.Resolve(y)!=null)return false;
   for(int i=0;i<256;i++)s.Issue(b);
   try{s.Issue(b);return false;}catch(InvalidOperationException){}
   s.RevokeAccount("b");if(s.Resolve(s.Issue(a))!=a)return false;
   var context=new NativeCompanyContext(new[]{"A","B"},"A");
   string admin=s.IssueOwned(a,context),viewer=s.IssueOwned(b,context);
   if(s.ExecuteOwned(admin,"biz.write",v=>v.Active)!="A")return false;
   try{s.ExecuteOwned(viewer,"biz.write",v=>v.Active);return false;}catch(UnauthorizedAccessException){}
   try{s.ExecuteOwned(admin,"data.restore",v=>v.Active);return false;}catch(UnauthorizedAccessException){}
   try{s.SwitchOwned(admin,"C");return false;}catch(UnauthorizedAccessException){}
   string next=s.SwitchOwned(admin,"B");
   if(s.Resolve(admin)!=null||s.ExecuteOwned(next,"report.read",v=>v.Active)!="B")return false;
   s.RevokeAccount("a");
   try{s.ExecuteOwned(next,"report.read",v=>v.Active);return false;}catch(UnauthorizedAccessException){}
   return s.ExecuteOwned(viewer,"report.read",v=>v.Active)=="A";
  }
 }
 // Mirror permissions.js V3.3/B4. Unknown roles and permissions deny by default.
 // Account-mode only: single mode and installation administrator require separate trusted enrollment.
 internal static bool NativeCan(NativePrincipal principal,string permission){
  if(principal==null)return false;
  string role=principal.Role;
  if(role!="admin"&&role!="entry"&&role!="view")return false;
  switch(permission){
   case "report.read":return true;
   case "biz.write":case "backup.run":return role=="admin"||role=="entry";
   case "config.paths":case "data.restore":case "period.close":case "license.update":case "templates.manage":
   case "users.manage":case "auth.mode":case "company.add":return role=="admin";
   default:return false;
  }
 }
 internal static bool NativeNeedsStepUp(string permission){
  switch(permission){
   case "config.paths":case "data.restore":case "license.update":
   case "users.manage":case "auth.mode":case "company.add":return true;
   default:return false;
  }
 }
 static int NativePermissionSelfTest(string fixture){
  var rows=new JavaScriptSerializer().Deserialize<Dictionary<string,object>[]>(File.ReadAllText(fixture,Encoding.UTF8));
  if(rows==null||rows.Length==0)return 1;
  foreach(var row in rows){
   string role=(string)row["role"],permission=(string)row["permission"];
   var principal=new NativePrincipal(new NativeAccount{Id="test",Username="test",Role=role});
   if(NativeCan(principal,permission)!=(bool)row["allowed"]||NativeNeedsStepUp(permission)!=(bool)row["stepUp"])return 1;
  }
  return NativeCan(null,"report.read")?1:0;
 }
 // Strict company context for future authenticated routes. No inference from counterparties.
 internal sealed class NativeCompanyContext {
  readonly HashSet<string> allowed;
  internal readonly string Active;
  internal NativeCompanyContext(IEnumerable<string> authorized,string active){
   if(authorized==null)throw new ArgumentNullException("authorized");
   allowed=new HashSet<string>(StringComparer.Ordinal);
   foreach(string id in authorized){
    if(String.IsNullOrWhiteSpace(id)||id!=id.Trim())throw new ArgumentException("Invalid company identifier.");
    allowed.Add(id);
   }
   if(String.IsNullOrWhiteSpace(active)||!allowed.Contains(active))throw new UnauthorizedAccessException("Company not authorized.");
   Active=active;
  }
  internal bool CanReadOwner(string owner){return !String.IsNullOrWhiteSpace(owner)&&allowed.Contains(owner);}
  internal bool CanWriteOwner(string owner){return CanReadOwner(owner)&&String.Equals(owner,Active,StringComparison.Ordinal);}
  internal bool CanChangeOwner(string before,string after){return CanWriteOwner(before)&&String.Equals(before,after,StringComparison.Ordinal);}
  internal List<string> ReadScope(bool all){return all?allowed.OrderBy(x=>x,StringComparer.Ordinal).ToList():new List<string>{Active};}
  internal NativeCompanyContext Switch(string active){return new NativeCompanyContext(allowed,active);}
  internal static bool SelfTest(){
   var input=new List<string>{"A","B"};var c=new NativeCompanyContext(input,"A");input.Add("C");
   if(!c.CanReadOwner("B")||c.CanReadOwner("C")||c.CanReadOwner(null)||c.CanReadOwner("")||c.CanReadOwner("a"))return false;
   if(!c.CanWriteOwner("A")||c.CanWriteOwner("B")||c.CanWriteOwner(null)||c.CanChangeOwner("A","B")||!c.CanChangeOwner("A","A"))return false;
   if(!c.ReadScope(false).SequenceEqual(new[]{"A"})||!c.ReadScope(true).SequenceEqual(new[]{"A","B"}))return false;
   c.ReadScope(true).Add("C");if(c.CanReadOwner("C"))return false;
   var b=c.Switch("B");if(!b.CanWriteOwner("B")||b.CanWriteOwner("A")||!c.CanWriteOwner("A"))return false;
   try{c.Switch("C");return false;}catch(UnauthorizedAccessException){}
   try{new NativeCompanyContext(new string[0],"A");return false;}catch(UnauthorizedAccessException){}
   return true;
  }
 }
}

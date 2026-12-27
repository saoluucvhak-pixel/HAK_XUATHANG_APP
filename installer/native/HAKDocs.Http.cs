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
 static async Task HandleDb(Stream stream,string method,string path,Dictionary<string,string> headers,bool cors){
  int code=200;object resp=null;string why="";
  try{
   if(!headers.ContainsKey("X-HAK-Client")||headers["X-HAK-Client"]!="documents-v1"){DrainBody(stream,headers);SecLog("client",path,403,"client");await Reply(stream,403,DbErr("client","Yêu cầu cục bộ không hợp lệ.",null),cors);return;}
   if(!headers.ContainsKey("X-HAK-Token")||!TokenOk(headers["X-HAK-Token"])){DrainBody(stream,headers);SecLog("token",path,403,"token");await Reply(stream,403,DbErr("token","Thiếu hoặc sai mã bảo vệ của app. Hãy mở app bằng lối tắt HAK.",null),cors);return;}
   if(path.StartsWith("/db/native/",StringComparison.Ordinal)){
    await HandleNativeAccount(stream,method,path,headers,cors);
    return;
   }
   if(method=="GET"&&path=="/db/status"){
    var db=GetDb();
    var status=new Dictionary<string,object>{{"app","hak-db"},{"backend","sqlite"},{"active",db.Meta("active_backend")},{"schema",db.SchemaVersion()}};
    string session;int sessionCode;object sessionError;
    var principal=headers.TryGetValue("X-HAK-Session",out session)?NativeAccounts.Value.DataSession(session,path,null,out sessionCode,out sessionError):null;
    if(principal!=null){
     var fi=new FileInfo(db.File);
     status["file"]=db.File;status["dataDir"]=DataDir;status["size"]=fi.Exists?fi.Length:0;status["sqlite"]=HakDb.LibVersion();
     if(principal.Full)status["counts"]=db.Counts();
    }
    resp=status;
   }
   else if(method!="POST"){code=405;resp=DbErr("bad-request","Phương thức không hỗ trợ",null);}
   else{
    int length;if(!headers.ContainsKey("Content-Length")||!Int32.TryParse(headers["Content-Length"],out length)||length<1||length>36*1024*1024){DrainBody(stream,headers);await Reply(stream,413,DbErr("too-large","Yêu cầu quá lớn (giới hạn 36 MB)",null),cors);return;}
    var body=new byte[length];int count=0;while(count<length){int n=await stream.ReadAsync(body,count,length-count);if(n==0)throw new HakDbException("bad-request","Yêu cầu không đầy đủ");count+=n;}
    Dictionary<string,object> data;try{data=Json.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(body));}catch{throw new HakDbException("bad-request","JSON không hợp lệ");}
    if(data==null)throw new HakDbException("bad-request","JSON phải là đối tượng.");
    if(path=="/db/session"){var id=NewDbSessionId();List<string> scope=null;object sc=Get(data,"scope",null);if(sc!=null){scope=new List<string>();var arr=sc as System.Collections.IList;if(arr==null)throw new HakDbException("bad-request","Phạm vi công ty phải là danh sách.");foreach(var x in arr){var company=x as string;if(String.IsNullOrWhiteSpace(company))throw new HakDbException("bad-request","Mã công ty trong phạm vi không hợp lệ.");if(!scope.Contains(company))scope.Add(company);}}bool bootstrap=NativeAccounts.Value.Enrolled();if(bootstrap)scope=new List<string>(); /* ignore any client scope */ lock(DbSessions){PruneDbSessions(DateTime.UtcNow);DbSessions[id]=new DbSession{Scope=scope,User=Convert.ToString(Get(data,"user","")),Exp=DateTime.UtcNow.AddHours(8),Bootstrap=bootstrap};}resp=new Dictionary<string,object>{{"session",id},{"scope",scope},{"bootstrap",bootstrap}};}
    else if(path=="/db/session/close"){string sid=headers.ContainsKey("X-HAK-Session")?headers["X-HAK-Session"]:"";lock(DbSessions)DbSessions.Remove(sid);resp=new{ok=true};}
    else{
     DbSession ses=null;string sk=headers.ContainsKey("X-HAK-Session")?headers["X-HAK-Session"]:"";
     // Native session: scope and permission come from the DPAPI store, never from the request body.
     if(sk.StartsWith("native.",StringComparison.Ordinal)){object nativeErr;int nativeCode;DenialAudit.Last=null;ses=NativeAccounts.Value.DataSession(sk,path,Get(data,"ops",null),out nativeCode,out nativeErr);if(ses==null){code=nativeCode;resp=nativeErr;var dn=DenialAudit.Last;DenialAudit.Last=null;if(dn!=null){try{DenialAudit.Record(GetDb(),dn[0],dn[1],dn[2],dn[3],"");}catch(Exception){}}}}
     else lock(DbSessions){PruneDbSessions(DateTime.UtcNow);if(!DbSessions.TryGetValue(sk,out ses))ses=null;if(ses!=null&&!ses.Bootstrap&&NativeAccounts.Value.Enrolled()){DbSessions.Remove(sk);ses=null;} /* L9: đã ghi danh native: phiên cũ không do native cấp mất quyền */}
     if(ses==null){if(resp==null){code=401;resp=DbErr("no-session","Chưa đăng nhập hoặc phiên đã hết hạn",null);}}
     else if(path!="/db/tx"&&path!="/db/query"&&path!="/db/check"&&path!="/db/activate"&&path!="/db/deactivate"&&path!="/db/reset"&&path!="/db/backup"&&path!="/db/ownership"){code=404;resp=DbErr("bad-request","Không có điểm cuối "+path,null);}
     else{
     if(ses.Bootstrap&&path!="/db/check"&&path!="/db/query"&&path!="/db/tx")throw new HakDbException("scope","Cần đăng nhập để dùng dữ liệu nghiệp vụ.");
     if(ses.Bootstrap&&path=="/db/query"&&!String.Equals(Get(data,"table","") as string,"kv",StringComparison.Ordinal))throw new HakDbException("scope","Cần đăng nhập để đọc dữ liệu nghiệp vụ.");
     if(SystemTablesForbidden(ses,path,data))throw new HakDbException("scope","Bảng hệ thống hoặc mẫu dùng chung: không đủ quyền cho thao tác này.");
     if(path=="/db/tx"&&TxForbidden(ses,Get(data,"ops",null)))throw new HakDbException("scope","Thao tác ghi này cần quyền cao hơn hoặc phải đăng nhập.");
     var db=GetDb();
     if(ses.Bootstrap&&path=="/db/query"){EnsureKeyCol(data);var kvRows=db.Query(data,ses.Scope,new[]{"hak.gsync."});var kept=new List<Dictionary<string,object>>();foreach(var r in (List<Dictionary<string,object>>)kvRows["rows"])if(BootstrapKey(Convert.ToString(r.ContainsKey("key")?r["key"]:null),false))kept.Add(r);RedactAuthRows(kept);kvRows["rows"]=kept;if(kvRows.ContainsKey("total"))kvRows["total"]=(long)kept.Count;resp=kvRows;}
     else if(path=="/db/tx"&&ses.Role!=null&&ses.Scope!=null&&ses.Scope.Count==1&&DenialAuditOnly(Get(data,"ops",null))&&!NativeCan(new NativePrincipal(new NativeAccount{Role=ses.Role}),"biz.write")){
      // Giao diện chỉ BÁO một quyết định từ chối; HAKDocs tự dựng dòng nhật ký (thời điểm, người dùng, công ty, vai trò do phiên; mã quyền trong danh sách đóng).
      var denyResults=new List<object>();
      foreach(var o in (System.Collections.IList)Get(data,"ops",null)){
       var drow=Get((Dictionary<string,object>)o,"row",null) as Dictionary<string,object>;
       var dafter=drow==null?null:Get(drow,"after",null);
       DenialAudit.Record(db,ses.User,ses.Scope[0],ses.Role,DenialAudit.PermOf(dafter),DenialAudit.SeqOf(dafter));
       denyResults.Add(new Dictionary<string,object>{{"table","audit_log"},{"seq",0L}});
      }
      resp=new Dictionary<string,object>{{"results",denyResults}};
     }
     else if(path=="/db/tx"){
      var ops=Get(data,"ops",null);
      AuthRecordGuard(db,ses,ops);
      if(ses.Role!=null)BindAuditActor(ops,ses);
      HakDb.AuditActor=ses.Role!=null?ses.User:null;
      try{resp=new Dictionary<string,object>{{"results",db.Tx(ops,ses.Scope)}};}finally{HakDb.AuditActor=null;}
      // M3: quyền được thu hồi tại native ngay khi quản trị lưu hồ sơ tài khoản, không chờ trình duyệt gọi đồng bộ.
      if(ses.Role!=null&&TouchesAuthRecord(Get(data,"ops",null))){
       try{int sc;NativeAccounts.Value.Sync(sk,GetDb,out sc,true);if(sc!=200)SecLog("autosync",path,sc,"not-applied");}
       catch(Exception){SecLog("autosync",path,500,"error");}
      }
     }
     else if(path=="/db/query"){EnsureKeyCol(data);var qr=db.Query(data,ses.Scope,(ses.Role!=null&&!CanConfigureSync(ses))?new[]{"hak.gsync."}:null);if(String.Equals(Get(data,"table","") as string,"kv",StringComparison.Ordinal)&&(ses.Bootstrap||(ses.Role!=null&&!NativeCan(new NativePrincipal(new NativeAccount{Role=ses.Role}),"users.manage"))))RedactAuthRows((List<Dictionary<string,object>>)qr["rows"]);resp=qr;}
     else if(path=="/db/check")resp=db.Check();
     else if(path=="/db/activate"||path=="/db/deactivate"||path=="/db/reset"){if(ses.Scope!=null&&!ses.Full)throw new HakDbException("scope","Chỉ tài khoản toàn quyền được đổi nguồn dữ liệu");if(!NativeStepOk(ses,data,ref code,ref resp)){}else resp=path=="/db/activate"?db.Activate(Get(data,"expected",null) as Dictionary<string,object>):path=="/db/deactivate"?db.Deactivate():db.Reset();}
     else if(path=="/db/ownership"){
      if(ses.Scope!=null&&!ses.Full)throw new HakDbException("scope","Chỉ tài khoản toàn quyền được xem hoặc gán chủ sở hữu dữ liệu");
      var oact=Get(data,"action","") as string;
      if(ses.Role==null)throw new HakDbException("scope","Chỉ tài khoản native đã xác thực mới được xem hoặc gán chủ sở hữu dữ liệu");
      var ownAllowed=ses.Scope!=null?ses.Scope:ses.Companies; /* chưa có giấy phép nào: dùng danh sách công ty của tài khoản */
      if(oact=="assign"&&(ownAllowed==null||ownAllowed.Count==0))throw new HakDbException("scope","Gán chủ sở hữu cần phạm vi công ty của tài khoản");
      if(oact=="report")resp=db.OwnershipReport(ownAllowed);
      else if(oact=="rollback"){if(!NativeStepOk(ses,data,ref code,ref resp)){}else{db.OwnershipRollback();SecLog("ownership-rollback",path,200,"ok");resp=new Dictionary<string,object>{{"rolledBack",true}};}}
      else if(oact=="assign"){if(!NativeStepOk(ses,data,ref code,ref resp)){}else{resp=db.OwnershipAssign(Get(data,"entity","") as string,Get(data,"id","") as string,Get(data,"company","") as string,ses.User,Get(data,"reason","") as string,ownAllowed);SecLog("ownership-assign",path,200,"ok");}}
      else throw new HakDbException("bad-request","Hành động không hỗ trợ");
     }
     else if(path=="/db/backup"){if(ses.Scope!=null&&!ses.Full)throw new HakDbException("scope","Chỉ tài khoản toàn quyền mới sao lưu toàn bộ cơ sở dữ liệu");var bdir=Get(data,"dir",null) as string;if(String.IsNullOrEmpty(bdir)&&Object.Equals(Get(data,"useDefaultDir",false),true))bdir=Path.Combine(DataDir,"backups");resp=String.IsNullOrEmpty(bdir)?db.Backup(Path.Combine(DataDir,"backups",SafeBackupName((string)Get(data,"name","")))):BackupToDir(db,data,bdir);}
     }
    }
   }
  }catch(HakDbException e){why=e.Code;code=e.Code=="conflict"||e.Code=="fk"||e.Code=="unique"?409:e.Code=="scope"?403:e.Code=="bad-request"?400:500;resp=DbErr(e.Code,HidePaths(e.Message),e.Extra);}
  catch(Exception e){code=500;resp=DbErr("io",HidePaths(e.Message),null);}
  if(code==401||code==403)SecLog("deny",path,code,why);
  await Reply(stream,code,resp,cors);
 }

 /* M5: chỉ nhận địa chỉ máy chủ cục bộ (chống DNS rebinding). */
 static bool HostOk(string host){
  if(String.IsNullOrEmpty(host))return false;
  var h=host.Trim().ToLowerInvariant();
  return h=="127.0.0.1:"+Port||h=="localhost:"+Port||h=="127.0.0.1"||h=="localhost";
 }
 /* M5: nhật ký bảo mật của HAKDocs. Chỉ ghi loại sự kiện, đường dẫn (không chuỗi truy vấn), mã trả về và mã lỗi ngắn; không bao giờ ghi mật khẩu, mã phiên, mã bảo vệ hay giấy phép. */
 static readonly object SecLogGate=new object();
 static void SecLog(string kind,string path,int code,string reason){
  try{
   Func<string,string> clean=x=>{var t=new StringBuilder();foreach(char c in x??""){if(c>=' '&&c!='\t'&&c<127)t.Append(c);if(t.Length>=80)break;}return t.ToString();};
   string p=clean((path??"").Split('?')[0]);
   lock(SecLogGate){
    Directory.CreateDirectory(DataDir);
    var f=Path.Combine(DataDir,"security.log");var fi=new FileInfo(f);
    if(fi.Exists&&fi.Length>2*1024*1024){var old=f+".1";if(File.Exists(old))File.Delete(old);File.Move(f,old);}
    File.AppendAllText(f,DateTime.UtcNow.ToString("o")+"\t"+clean(kind)+"\t"+p+"\t"+code+"\t"+clean(reason)+"\r\n",Encoding.UTF8);
   }
  }catch{}
 }
 static bool NativeStepOk(DbSession ses,Dictionary<string,object> data,ref int code,ref object resp){
  if(ses.Role==null)return true;
  if(!NativeCan(new NativePrincipal(new NativeAccount{Role=ses.Role}),"data.restore"))throw new HakDbException("scope","Vai trò của tài khoản không được đổi nguồn dữ liệu.");
  int sc;object se;
  if(NativeAccounts.Value.StepUp(ses.User,Get(data,"password",null) as string,out sc,out se))return true;
  code=sc;resp=se;return false;
 }
 static readonly Lazy<NativeAccountRoutes> NativeAccounts=new Lazy<NativeAccountRoutes>(
  ()=>new NativeAccountRoutes(Path.Combine(DataDir,"native-credentials.bin")));
 static async Task HandleNativeAccount(Stream stream,string method,string path,Dictionary<string,string> headers,bool cors){
  Dictionary<string,object> request=null;
  bool hasBody=method=="POST"&&(path=="/db/native/login"||path=="/db/native/enroll"||path=="/db/native/password"||path=="/db/native/license/register"||path=="/db/native/switch"||path=="/db/native/query"||path=="/db/native/tx");
  if(hasBody){
   int length;string count;
   int limit=path=="/db/native/tx"?8*1024*1024:path=="/db/native/query"?1024*1024:(path=="/db/native/enroll"||path=="/db/native/license/register")?65536:4096;
   if(!headers.TryGetValue("Content-Length",out count)||!Int32.TryParse(count,out length)||length<1||length>limit){
    await Reply(stream,400,DbErr("bad-request","Yêu cầu không hợp lệ.",null),cors);return;
   }
   var body=new byte[length];
   try{
    int offset=0;
    while(offset<length){
     int n=await stream.ReadAsync(body,offset,length-offset);
     if(n==0)break;
     offset+=n;
    }
    if(offset==length)request=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(new UTF8Encoding(false,true).GetString(body));
   }catch(ArgumentException){}catch(InvalidOperationException){}
   finally{Array.Clear(body,0,body.Length);}
  }
  if(method=="POST"&&!hasBody)DrainBody(stream,headers); // unread request bytes + close can reset the connection and lose the reply
  int code;
  string token;headers.TryGetValue("X-HAK-Session",out token);
  object response;
  if(path=="/db/native/query"||path=="/db/native/tx"){
   if(method!="POST"){code=405;response=DbErr("method","Phương thức không hỗ trợ.",null);}
   else response=NativeAccounts.Value.Owned(path=="/db/native/query"?"query":"tx",token,request,GetDb,out code);
  }else if(path=="/db/native/license/status"){
   if(method!="GET"){code=405;response=DbErr("method","Phương thức không hỗ trợ.",null);}
   else response=NativeAccounts.Value.LicenseStatus(token,out code);
  }else if(path=="/db/native/license/register"){
   if(method!="POST"){code=405;response=DbErr("method","Phương thức không hỗ trợ.",null);}
   else response=NativeAccounts.Value.RegisterLicense(token,request,out code);
  }else if(path=="/db/native/enroll"||path=="/db/native/sync"||path=="/db/native/password"){
   if(method!="POST"){code=405;response=DbErr("method","Phương thức không hỗ trợ.",null);}
   else if(path=="/db/native/password")response=NativeAccounts.Value.ChangePassword(token,request,GetDb,out code);
   else if(path=="/db/native/enroll")response=NativeAccounts.Value.Enroll(request,GetDb,Path.Combine(DataDir,"hak.db"),out code);
   else response=NativeAccounts.Value.Sync(token,GetDb,out code);
  }else response=NativeAccounts.Value.Dispatch(method,path,token,request,out code);
  await Reply(stream,code,response,cors);
 }
 static object Get(Dictionary<string,object> d,string k,object fallback){object v;return d.TryGetValue(k,out v)?v:fallback;}
 static async Task Handle(TcpClient client){
  using(client){client.ReceiveTimeout=15000;client.SendTimeout=15000;var stream=client.GetStream();var header=new List<byte>();int v;
   while(header.Count<32768&&(v=stream.ReadByte())>=0){header.Add((byte)v);int n=header.Count;if(n>=4&&header[n-4]==13&&header[n-3]==10&&header[n-2]==13&&header[n-1]==10)break;}
   var lines=Encoding.ASCII.GetString(header.ToArray()).Split(new[]{"\r\n"},StringSplitOptions.None);var request=lines[0].Split(' ');var headers=new Dictionary<string,string>(StringComparer.OrdinalIgnoreCase);
   foreach(var line in lines.Skip(1)){int i=line.IndexOf(':');if(i>0)headers[line.Substring(0,i)]=line.Substring(i+1).Trim();}
   string origin=headers.ContainsKey("Origin")?headers["Origin"]:"";
   if(origin!="null"&&origin!=""){await Reply(stream,403,new{error="Only the local HAK file app can use Windows OCR."},false);return;}
   string method=request.Length>0?request[0]:"",path=request.Length>1?request[1]:"";
   if(header.Count==0)return;
   string hostHeader;
   if(!headers.TryGetValue("Host",out hostHeader)||!HostOk(hostHeader)){DrainBody(stream,headers);SecLog("host",path,403,"host");await Reply(stream,403,DbErr("host","Địa chỉ máy chủ không hợp lệ.",null),origin=="null");return;}
   if(method=="OPTIONS"){await Reply(stream,200,new{ok=true},origin=="null");return;}
   if(method=="GET"&&path=="/status"){await Reply(stream,200,Status(),origin=="null");return;}
   if(path.StartsWith("/db/")){await HandleDb(stream,method,path,headers,origin=="null");return;}
   if(method!="POST"||(path!="/ocr"&&path!="/downloads"&&path!="/save-download"&&path!="/download-files"&&path!="/verify-download"&&path!="/install-login/consumed")||!headers.ContainsKey("X-HAK-Client")||headers["X-HAK-Client"]!="documents-v1"){DrainBody(stream,headers);await Reply(stream,403,new{error="Invalid local OCR request."},origin=="null");return;}
   if(!headers.ContainsKey("X-HAK-Token")||!TokenOk(headers["X-HAK-Token"])){DrainBody(stream,headers);await Reply(stream,403,new{error="Thiếu hoặc sai mã bảo vệ của app. Hãy mở app bằng lối tắt HAK (không mở trực tiếp file index.html)."},origin=="null");return;}
   DbSession supportSession=null;
   if(path!="/install-login/consumed"&&NativeAccounts.Value.Enrolled()){
    string session;int sessionCode=401;object sessionError=null;
    if(headers.TryGetValue("X-HAK-Session",out session))
     supportSession=NativeAccounts.Value.DataSession(session,path,null,out sessionCode,out sessionError);
    if(supportSession==null){
     DrainBody(stream,headers);
     if(sessionError==null){sessionCode=401;sessionError=DbErr("no-session","Cần đăng nhập để dùng công cụ HAK.",null);}
     SecLog("support-deny",path,sessionCode,"session");
     await Reply(stream,sessionCode,sessionError,origin=="null");return;
    }
   }
   int length;if(!headers.ContainsKey("Content-Length")||!Int32.TryParse(headers["Content-Length"],out length)||length<1||length>36*1024*1024){int declared;if(headers.ContainsKey("Content-Length")&&Int32.TryParse(headers["Content-Length"],out declared)&&declared>0){var sink=new byte[65536];long left=Math.Min((long)declared,256L*1024*1024);try{while(left>0){int got=await stream.ReadAsync(sink,0,(int)Math.Min((long)sink.Length,left));if(got<=0)break;left-=got;}}catch{}}await Reply(stream,413,new{error="Request is too large (limit 36 MB)."},origin=="null");return;}
   var gate=path=="/ocr"?Busy:FileBusy;
   if(path=="/ocr"){if(!await gate.WaitAsync(0)){await Reply(stream,409,new{error="OCR is processing another document. Please wait."},origin=="null");return;}}
   else if(!await gate.WaitAsync(TimeSpan.FromMinutes(10))){await Reply(stream,409,new{error="A Save dialog is still open. Close it and try again."},origin=="null");return;}
   object response=null;int responseCode=200;
   try {var body=new byte[length];int count=0;while(count<length){int n=await stream.ReadAsync(body,count,length-count);if(n==0)throw new Exception("Incomplete request.");count+=n;}
    var data=Json.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(body));
    if(path=="/install-login/consumed"){response=new{ok=InstallLogin.Consume(Root,Convert.ToString(Get(data,"id","")))};}
    else if(path=="/verify-download"){response=VerifyDownload(data,supportSession);}
    else if(path=="/download-files"){response=DownloadAction(data,supportSession);}
    else if(path=="/save-download"){response=SaveDownload(data,supportSession);}
    else if(path=="/downloads"){var action=(string)Get(data,"action","");if(action=="create"&&supportSession!=null&&!NativeCan(new NativePrincipal(new NativeAccount{Role=supportSession.Role}),"biz.write")){
     SecLog("support-deny",path,403,"scope");responseCode=403;response=DbErr("scope","Tài khoản chỉ xem không được tạo thư mục.",null);
    }else{if(action!="open"&&action!="create")throw new Exception("Unknown folder action.");var name=(string)Get(data,"name","");if(action=="create"&&String.IsNullOrWhiteSpace(name))throw new Exception("Nhập tên thư mục.");var folder=DownloadFolder(name);if(action=="create")Directory.CreateDirectory(folder);if(!Directory.Exists(folder))throw new Exception("Thư mục chưa tồn tại.");Process.Start(new ProcessStartInfo(folder){UseShellExecute=true});response=new{ok=true,path=folder};}}
    else {var bytes=Convert.FromBase64String((string)Get(data,"base64",""));
    var job=Read(bytes,Convert.ToInt32(Get(data,"from",1)),Convert.ToInt32(Get(data,"to",0)),(string)Get(data,"language",""),(string)Get(data,"kind","document"));
    response=await job;}
   }catch(Exception e){responseCode=400;response=new{error=HidePaths(e.Message)};}finally{gate.Release();}
   await Reply(stream,responseCode,response,origin=="null");
  }
 }
 /* Mã bảo vệ: HAKDocs ghi vào native\hakdocs-token.js (app nạp bằng thẻ script). Trang web bên ngoài (iframe sandbox cũng có Origin "null") không đọc được file này nên không gọi được OCR / hộp Lưu / mở thư mục. */
 static string TokenFile {get{return Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"hakdocs-token.js");}}
 static readonly TimeSpan StartupTokenTtl=TimeSpan.FromHours(24);
 /* Mã chỉ sống 24 giờ kể từ khi máy chủ khởi động. Trình mở app (lối tắt HAK) hỏi máy chủ đang chạy trước khi dùng lại: mã còn dưới TokenRenewMargin
    thì máy chủ dừng hẳn (hoàn tất yêu cầu đang chạy, xóa mã, nhả mutex) và trình mở khởi động máy chủ mới với mã mới, để cửa sổ vừa mở không bị ngắt giữa chừng.
    Trình mở không đọc mã; chỉ máy chủ tự quyết theo tuổi mã của chính nó. Không nới thời hạn, không đổi cách kiểm mã. */
 static readonly TimeSpan TokenRenewMargin=TimeSpan.FromHours(2);
 const string ServeMutexName="Local\\HAK.WindowsOCR.31879",RenewRequestName="Local\\HAK.Renew.31879",RenewAnswerName="Local\\HAK.RenewAnswer.31879";
 static bool TokenNeedsRenewal(TimeSpan elapsed){return elapsed>=StartupTokenTtl-TokenRenewMargin;}
 sealed class StartupToken {
  readonly string value;
  readonly Stopwatch age=Stopwatch.StartNew();
  readonly TimeSpan head;
  internal StartupToken(string value):this(value,TimeSpan.Zero){}
  internal StartupToken(string value,TimeSpan head){this.value=value;this.head=head;}
  internal TimeSpan Elapsed {get{return head+age.Elapsed;}}
  internal bool Active {get{return Elapsed<StartupTokenTtl;}}
  internal bool Matches(string given){return Matches(given,Elapsed);}
  internal bool Matches(string given,TimeSpan elapsed){
   if(elapsed>=StartupTokenTtl||given==null||given.Length!=value.Length)return false;
   int diff=0;for(int i=0;i<value.Length;i++)diff|=value[i]^given[i];
   return diff==0;
  }
 }
 static volatile StartupToken startupToken;
 // Chỉ tiến trình phục vụ giữ mutex mới ghi mã. Luôn thay tệp còn sót sau khi lần chạy trước dừng đột ngột.
 static string NewToken(string file){
  var bytes=new byte[16];using(var rng=RandomNumberGenerator.Create())rng.GetBytes(bytes);
  var token=BitConverter.ToString(bytes).Replace("-","").ToLowerInvariant();
  var temp=file+".tmp";
  try{
   File.WriteAllText(temp,"window.HAK_DOCS_TOKEN='"+token+"';\r\n",new UTF8Encoding(false));
   if(File.Exists(file))File.Replace(temp,file,null);else File.Move(temp,file);
  }finally{if(File.Exists(temp))File.Delete(temp);}
  return token;
 }
 static bool TokenRotationSelfTest(){
  string dir=Path.Combine(Path.GetTempPath(),"hak-token-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(dir);
  try{
   string file=Path.Combine(dir,"hakdocs-token.js");
   string oldValue=NewToken(file),newValue=NewToken(file);
   var token=new StartupToken(newValue);
   var re=new System.Text.RegularExpressions.Regex("^[0-9a-f]{32}$");
   return re.IsMatch(oldValue)&&re.IsMatch(newValue)&&File.ReadAllText(file)=="window.HAK_DOCS_TOKEN='"+newValue+"';\r\n"&&
    token.Matches(newValue,StartupTokenTtl-TimeSpan.FromTicks(1))&&!token.Matches(oldValue,TimeSpan.Zero)&&
    !token.Matches(newValue,StartupTokenTtl)&&!token.Matches(newValue,StartupTokenTtl+TimeSpan.FromSeconds(1));
  }finally{Directory.Delete(dir,true);}
 }
 static bool TokenRenewalSelfTest(){
  var limit=StartupTokenTtl-TokenRenewMargin;
  const string value="0123456789abcdef0123456789abcdef";
  var aged=new StartupToken(value,limit);
  return TokenRenewMargin>TimeSpan.Zero&&TokenRenewMargin<StartupTokenTtl&&
   !TokenNeedsRenewal(TimeSpan.Zero)&&!TokenNeedsRenewal(limit-TimeSpan.FromTicks(1))&&TokenNeedsRenewal(limit)&&TokenNeedsRenewal(StartupTokenTtl)&&
   !TokenNeedsRenewal(new StartupToken(value).Elapsed)&&aged.Active&&TokenNeedsRenewal(aged.Elapsed)&&aged.Matches(value)&&
   !aged.Matches(value,StartupTokenTtl)&&!new StartupToken(value,StartupTokenTtl).Active&&!new StartupToken(value,StartupTokenTtl).Matches(value);
 }
 static TimeSpan InitialTokenAge(){
#if HAK_QA_BUILD
  // Chỉ bản QA: giả lập máy chủ đã chạy tới ngưỡng đổi mã để kiểm thử trên Windows (installer/native/test.ps1).
  if(Environment.GetEnvironmentVariable("HAK_NATIVE_TEST_FIXTURE")=="1"&&Environment.GetEnvironmentVariable("HAK_TEST_TOKEN_AGED")=="1")return StartupTokenTtl-TokenRenewMargin;
#endif
  return TimeSpan.Zero;
 }
 static bool TokenOk(string given){var token=startupToken;return token!=null&&token.Matches(given);}
 /* Đọc bỏ phần thân yêu cầu trước khi trả lỗi: đóng kết nối khi còn dữ liệu chưa đọc làm Windows gửi RST → trình duyệt chỉ thấy "Failed to fetch" thay vì lỗi 403 rõ ràng. */
 static void DrainBody(Stream s,Dictionary<string,string> h){int n;if(h.ContainsKey("Content-Length")&&Int32.TryParse(h["Content-Length"],out n)&&n>0){var buf=new byte[65536];long left=Math.Min((long)n,64L*1024*1024);try{while(left>0){int r=s.Read(buf,0,(int)Math.Min((long)buf.Length,left));if(r<=0)break;left-=r;}}catch{}}}
 static async Task Reply(Stream s,int code,object data,bool cors){byte[] bytes;try{bytes=Encoding.UTF8.GetBytes(Json.Serialize(data));}catch(InvalidOperationException){code=500;bytes=Encoding.UTF8.GetBytes("{\"error\":{\"code\":\"too-large\",\"message\":\"Kết quả vượt 45 MB. Hãy truy vấn theo từng phần (limit / offset).\"}}");}string retry="";if(code==429){var envelope=data as Dictionary<string,object>;var err=envelope==null?null:Get(envelope,"error",null) as Dictionary<string,object>;int seconds;if(err!=null&&Int32.TryParse(Convert.ToString(Get(err,"retryAfter",null)),out seconds)&&seconds>0)retry="Retry-After: "+seconds+"\r\n";}var head="HTTP/1.1 "+code+" "+(code==200?"OK":"Error")+"\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: "+bytes.Length+"\r\n"+retry+(cors?"Access-Control-Allow-Origin: null\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type, X-HAK-Client, X-HAK-Token, X-HAK-Session\r\n"+(retry.Length>0?"Access-Control-Expose-Headers: Retry-After\r\n":"")+"Access-Control-Allow-Private-Network: true\r\n":"")+"\r\n";var h=Encoding.ASCII.GetBytes(head);await s.WriteAsync(h,0,h.Length);await s.WriteAsync(bytes,0,bytes.Length);}
 static bool LoginRetryHeaderSelfTest(){using(var stream=new MemoryStream()){var data=DbErr("locked","locked",new Dictionary<string,object>{{"retryAfter",17}});Reply(stream,429,data,true).GetAwaiter().GetResult();var wire=Encoding.UTF8.GetString(stream.ToArray());return wire.StartsWith("HTTP/1.1 429 Error\r\n",StringComparison.Ordinal)&&wire.Contains("Retry-After: 17\r\n")&&wire.Contains("Access-Control-Expose-Headers: Retry-After\r\n")&&wire.Contains("\"retryAfter\":17");}}
 static void Serve(){
  using(var single=new Mutex(false,ServeMutexName))
  using(var renew=new EventWaitHandle(false,EventResetMode.AutoReset,RenewRequestName))
  using(var answer=new EventWaitHandle(false,EventResetMode.AutoReset,RenewAnswerName)){
   try{if(!single.WaitOne(0))return;}catch(AbandonedMutexException){/* mutex đã thuộc phiên này */}
   var listener=new TcpListener(IPAddress.Loopback,Port);
   var requests=new List<Task>();
   bool renewing=false;
   try{
    var token=new StartupToken(NewToken(TokenFile),InitialTokenAge());
    startupToken=token;
    listener.Start(512);
    while(token.Active){
     // Trình mở app hỏi trước khi dùng lại máy chủ: còn đủ hạn thì trả lời ngay; sắp hết hạn thì dừng để trình mở khởi động máy chủ mới với mã mới.
     if(renew.WaitOne(0)){if(TokenNeedsRenewal(token.Elapsed)){renewing=true;break;}answer.Set();}
     if(!listener.Server.Poll(200000,SelectMode.SelectRead))continue;
     if(!token.Active)break;
     var client=listener.AcceptTcpClient();
     requests.RemoveAll(request=>request.IsCompleted);
     requests.Add(Task.Run(async()=>{try{await Handle(client);}catch{client.Close();}}));
    }
   }finally{
    listener.Stop();
    if(renewing)answer.Set();
    // Hết hạn thì ngừng nhận yêu cầu mới; giao dịch đang chạy được hoàn tất trước khi thoát.
    try{Task.WaitAll(requests.ToArray());}
    finally{startupToken=null;try{File.Delete(TokenFile);}finally{single.ReleaseMutex();}}
   }
  }
 }
 /* Trình mở app, khi đã có máy chủ đang nghe: yêu cầu máy chủ tự đổi nếu mã sắp hết hạn, rồi chờ nó nhả mutex để máy chủ mới lấy được.
    Máy chủ bản cũ không trả lời thì dùng tiếp như trước. */
 static void RetireExpiringServer(){
  using(var renew=new EventWaitHandle(false,EventResetMode.AutoReset,RenewRequestName))
  using(var answer=new EventWaitHandle(false,EventResetMode.AutoReset,RenewAnswerName)){
   answer.Reset();renew.Set();
   if(!answer.WaitOne(3000))renew.Reset();
  }
  if(ServerListening())return;
  using(var single=new Mutex(false,ServeMutexName)){
   try{if(single.WaitOne(TimeSpan.FromMinutes(2)))single.ReleaseMutex();}
   catch(AbandonedMutexException){single.ReleaseMutex();}
  }
 }
 static bool ServerListening(){
  try{
   using(var client=new TcpClient()){
    var pending=client.BeginConnect(IPAddress.Loopback,Port,null,null);
    using(var done=pending.AsyncWaitHandle){
     if(!done.WaitOne(200))return false;
     client.EndConnect(pending);
     return true;
    }
   }
  }catch(SocketException){return false;}
 }
}

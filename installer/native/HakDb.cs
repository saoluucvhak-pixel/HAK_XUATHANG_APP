using System;
using System.IO;
using System.Text;
using System.Linq;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Security.Cryptography;
/* HAKDB: lõi SQLite của HAKDocs. CÙNG hợp đồng với tools/hakdb/engine.cjs (bản tham chiếu Node, có bộ test) — sửa một nơi phải sửa nơi kia.
 * Gọi winsqlite3.dll (có sẵn trong Windows 10 1809+/11) bằng P/Invoke: không cần đóng gói DLL. Không có SQL từ trang web:
 * chỉ CRUD theo bảng / cột lấy từ schema (PRAGMA table_info), mọi giá trị là tham số. Tất cả thao tác chạy tuần tự dưới một khóa (một kết nối). */
class HakDbException : Exception {
 public string Code; public Dictionary<string,object> Extra=new Dictionary<string,object>();
 public HakDbException(string code,string message):base(message){Code=code;}
 public HakDbException With(string k,object v){Extra[k]=v;return this;}
}
static class Sqlite {
 const string Dll="winsqlite3.dll";
 public const int OK=0,ROW=100,DONE=101,OPEN_READONLY=1,OPEN_READWRITE=2,OPEN_CREATE=4,OPEN_URI=0x40,TRANSIENT=-1;
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern int sqlite3_open_v2(byte[] file,out IntPtr db,int flags,IntPtr vfs);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern int sqlite3_close_v2(IntPtr db);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern int sqlite3_prepare_v2(IntPtr db,byte[] sql,int n,out IntPtr stmt,IntPtr tail);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern int sqlite3_step(IntPtr stmt);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern int sqlite3_finalize(IntPtr stmt);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern int sqlite3_bind_null(IntPtr stmt,int i);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern int sqlite3_bind_int64(IntPtr stmt,int i,long v);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern int sqlite3_bind_double(IntPtr stmt,int i,double v);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern int sqlite3_bind_text(IntPtr stmt,int i,byte[] v,int n,IntPtr destructor);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern int sqlite3_bind_blob(IntPtr stmt,int i,byte[] v,int n,IntPtr destructor);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern int sqlite3_column_count(IntPtr stmt);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern int sqlite3_column_type(IntPtr stmt,int i);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern long sqlite3_column_int64(IntPtr stmt,int i);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern double sqlite3_column_double(IntPtr stmt,int i);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern IntPtr sqlite3_column_text(IntPtr stmt,int i);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern IntPtr sqlite3_column_blob(IntPtr stmt,int i);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern int sqlite3_column_bytes(IntPtr stmt,int i);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern IntPtr sqlite3_column_name(IntPtr stmt,int i);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern IntPtr sqlite3_errmsg(IntPtr db);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern int sqlite3_changes(IntPtr db);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern int sqlite3_busy_timeout(IntPtr db,int ms);
 [DllImport(Dll,CallingConvention=CallingConvention.Cdecl)] public static extern IntPtr sqlite3_libversion();
 public static byte[] U8(string s){return Encoding.UTF8.GetBytes(s+"\0");}
 public static string Str(IntPtr p){if(p==IntPtr.Zero)return null;int n=0;while(Marshal.ReadByte(p,n)!=0)n++;var b=new byte[n];Marshal.Copy(p,b,0,n);return Encoding.UTF8.GetString(b);}
}
class HakDb : IDisposable {
 internal const int Latest=1;
 public string File; IntPtr db=IntPtr.Zero; readonly object gate=new object();
 class Tbl { public List<string> Cols=new List<string>(); public Dictionary<string,string> Type=new Dictionary<string,string>(); public List<string> Pk=new List<string>(); public bool Rev,Company; public List<string> Blobs=new List<string>(); }
 Dictionary<string,Tbl> tables=new Dictionary<string,Tbl>();
 static readonly System.Text.RegularExpressions.Regex Ident=new System.Text.RegularExpressions.Regex("^[a-z_][a-z0-9_]*$");
 public static string LibVersion(){return Sqlite.Str(Sqlite.sqlite3_libversion());}
 public static HakDb Open(string file,string schemaSql,string expectedId=null){var h=new HakDb();h.File=file;try{Directory.CreateDirectory(Path.GetDirectoryName(file));h.OpenDb(expectedId!=null);if(expectedId!=null){var has=h.Rows("SELECT 1 AS x FROM sqlite_master WHERE type='table' AND name='meta'",new List<object>());if(has.Count==0||h.Meta("database_id")!=expectedId)throw new HakDbException("io","Danh tính DB không khớp; cần khôi phục đúng cơ sở dữ liệu.");}h.Migrate(schemaSql);h.LoadMeta();h.EnsureIdentity();}catch{h.Dispose();throw;}return h;}/* đóng kết nối khi mở/di trú lỗi (tránh rò tay cầm: Windows không xóa được tệp đang mở) */
 void OpenDb(bool existingOnly){
  if(!System.IO.File.Exists(File)&&(System.IO.File.Exists(File+"-wal")||System.IO.File.Exists(File+"-shm")||System.IO.File.Exists(File+"-journal")))throw new HakDbException("io","Thiếu tệp DB chính nhưng còn nhật ký SQLite; cần khôi phục dữ liệu, không tạo DB mới.");
  if(Sqlite.sqlite3_open_v2(Sqlite.U8(File),out db,Sqlite.OPEN_READWRITE|(existingOnly?0:Sqlite.OPEN_CREATE),IntPtr.Zero)!=Sqlite.OK)throw new HakDbException("io","Không mở được cơ sở dữ liệu: "+Err());
  Sqlite.sqlite3_busy_timeout(db,5000);
  // Khóa ngoại bật trên MỖI kết nối; WAL + synchronous=FULL (bền khi mất điện).
  Exec("PRAGMA foreign_keys=ON"); Exec("PRAGMA trusted_schema=OFF");
  var v=LibVersion().Split('.'); if(Int32.Parse(v[0])<3||(Int32.Parse(v[0])==3&&Int32.Parse(v[1])<27))throw new HakDbException("io","SQLite của Windows quá cũ ("+LibVersion()+"); cần ≥ 3.27.");
 }
 string Err(){return Sqlite.Str(Sqlite.sqlite3_errmsg(db));}
 void Exec(string sql){var st=Prepare(sql);try{int rc;while((rc=Sqlite.sqlite3_step(st))==Sqlite.ROW){}if(rc!=Sqlite.DONE)throw Wrap(rc);}finally{Sqlite.sqlite3_finalize(st);}}
 IntPtr Prepare(string sql){IntPtr st;if(Sqlite.sqlite3_prepare_v2(db,Sqlite.U8(sql),-1,out st,IntPtr.Zero)!=Sqlite.OK)throw Wrap(1);return st;}
 Exception Wrap(int rc){var m=Err();
  if(m.IndexOf("FOREIGN KEY",StringComparison.OrdinalIgnoreCase)>=0)return new HakDbException("fk","Vi phạm khóa ngoại (bản ghi con trỏ tới cha không tồn tại hoặc cha còn con): "+m);
  if(m.IndexOf("UNIQUE",StringComparison.OrdinalIgnoreCase)>=0||m.IndexOf("PRIMARY KEY",StringComparison.OrdinalIgnoreCase)>=0)return new HakDbException("unique","Trùng khóa duy nhất: "+m);
  if(m.IndexOf("NOT NULL",StringComparison.OrdinalIgnoreCase)>=0)return new HakDbException("bad-request","Thiếu giá trị bắt buộc: "+m);
  if(m.IndexOf("chỉ được thêm",StringComparison.OrdinalIgnoreCase)>=0)return new HakDbException("bad-request",m);
  return new HakDbException("io",m);}
 void Bind(IntPtr st,int i,object v){
  if(v==null){Sqlite.sqlite3_bind_null(st,i);return;}
  if(v is bool){Sqlite.sqlite3_bind_int64(st,i,((bool)v)?1:0);return;}
  if(v is int){Sqlite.sqlite3_bind_int64(st,i,(int)v);return;}
  if(v is long){Sqlite.sqlite3_bind_int64(st,i,(long)v);return;}
  if(v is decimal||v is double||v is float){double d=Convert.ToDouble(v);if(Double.IsNaN(d)||Double.IsInfinity(d))throw new HakDbException("bad-request","Số không hợp lệ (NaN / Infinity)");
   if(d==Math.Floor(d)&&Math.Abs(d)<9007199254740992.0)Sqlite.sqlite3_bind_int64(st,i,(long)d);else Sqlite.sqlite3_bind_double(st,i,d);return;}
  if(v is string){var b=Encoding.UTF8.GetBytes((string)v);Sqlite.sqlite3_bind_text(st,i,b,b.Length,(IntPtr)Sqlite.TRANSIENT);return;}
  var dict=v as Dictionary<string,object>;
  if(dict!=null&&dict.ContainsKey("$b64")){var bytes=Convert.FromBase64String((string)dict["$b64"]);Sqlite.sqlite3_bind_blob(st,i,bytes,bytes.Length,(IntPtr)Sqlite.TRANSIENT);return;}
  throw new HakDbException("bad-request","Giá trị cột phải là số, chuỗi, null hoặc {$b64}");
 }
 object Col(IntPtr st,int i){
  switch(Sqlite.sqlite3_column_type(st,i)){
   case 1:return Sqlite.sqlite3_column_int64(st,i);
   case 2:return Sqlite.sqlite3_column_double(st,i);
   case 3:return Sqlite.Str(Sqlite.sqlite3_column_text(st,i));
   case 4:{int n=Sqlite.sqlite3_column_bytes(st,i);var b=new byte[n];if(n>0)Marshal.Copy(Sqlite.sqlite3_column_blob(st,i),b,0,n);return new Dictionary<string,object>{{"$b64",Convert.ToBase64String(b)}};}
   default:return null;}
 }
 List<Dictionary<string,object>> Rows(string sql,List<object> args){
  var st=Prepare(sql);var rows=new List<Dictionary<string,object>>();
  try{for(int i=0;i<args.Count;i++)Bind(st,i+1,args[i]);int rc;
   while((rc=Sqlite.sqlite3_step(st))==Sqlite.ROW){var r=new Dictionary<string,object>();int n=Sqlite.sqlite3_column_count(st);for(int c=0;c<n;c++)r[Sqlite.Str(Sqlite.sqlite3_column_name(st,c))]=Col(st,c);rows.Add(r);}
   if(rc!=Sqlite.DONE)throw Wrap(rc);}
  finally{Sqlite.sqlite3_finalize(st);}
  return rows;
 }
 long Run(string sql,List<object> args){
  var st=Prepare(sql);
  try{for(int i=0;i<args.Count;i++)Bind(st,i+1,args[i]);int rc=Sqlite.sqlite3_step(st);if(rc!=Sqlite.DONE&&rc!=Sqlite.ROW)throw Wrap(rc);return Sqlite.sqlite3_changes(db);}
  finally{Sqlite.sqlite3_finalize(st);}
 }
 void Migrate(string schemaSql){
  var has=Rows("SELECT 1 AS x FROM sqlite_master WHERE type='table' AND name='meta'",new List<object>());
  int cur=0;
  if(has.Count>0){var r=Rows("SELECT value FROM meta WHERE key='schema_version'",new List<object>());if(r.Count>0)cur=Int32.Parse((string)r[0]["value"]);}
  if(cur>Latest)throw new HakDbException("bad-request","Cơ sở dữ liệu thuộc phiên bản mới hơn ("+cur+" > "+Latest+"): hãy cập nhật ứng dụng.");
  Exec("PRAGMA journal_mode=WAL"); Exec("PRAGMA synchronous=FULL");
  if(cur<1){
   Exec("BEGIN IMMEDIATE");
   try{
    foreach(var stmt in SplitSql(schemaSql))Exec(stmt);
    Run("INSERT INTO meta(key,value) VALUES('schema_version',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",new List<object>{"1"});
    Run("INSERT OR IGNORE INTO meta(key,value) VALUES('created_at',?)",new List<object>{DateTime.UtcNow.ToString("o")});
    Exec("COMMIT");
   }catch{try{Exec("ROLLBACK");}catch{}throw;}
  }
 }
 /* Tách schema thành từng câu: tôn trọng khối BEGIN…END của trigger và chuỗi trong nháy đơn. */
 static List<string> SplitSql(string sql){
  var outList=new List<string>();var sb=new StringBuilder();bool q=false;int depth=0;
  var lines=sql.Replace("\r\n","\n").Split('\n');
  foreach(var raw in lines){
   var line=raw;int cmt=-1;bool inq=false;
   for(int i=0;i<line.Length;i++){if(line[i]=='\'')inq=!inq;else if(!inq&&line[i]=='-'&&i+1<line.Length&&line[i+1]=='-'){cmt=i;break;}}
   if(cmt>=0)line=line.Substring(0,cmt);
   if(line.Trim().Length==0)continue;
   var up=line.ToUpperInvariant();
   if(System.Text.RegularExpressions.Regex.IsMatch(up,@"\bCREATE\s+TRIGGER\b"))depth=1;
   sb.Append(line).Append('\n');
   foreach(char ch in line){if(ch=='\'')q=!q;}
   var t=line.TrimEnd();
   if(!q&&t.EndsWith(";")){
    if(depth==1){if(System.Text.RegularExpressions.Regex.IsMatch(up,@"\bEND\s*;\s*$")){depth=0;outList.Add(sb.ToString().Trim().TrimEnd(';'));sb.Clear();}}
    else{outList.Add(sb.ToString().Trim().TrimEnd(';'));sb.Clear();}
   }
  }
  if(sb.ToString().Trim().Length>0)outList.Add(sb.ToString().Trim().TrimEnd(';'));
  return outList;
 }
 void LoadMeta(){
  tables.Clear();
  foreach(var nm in Rows("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",new List<object>())){
   var name=(string)nm["name"];var t=new Tbl();
   var cols=Rows("PRAGMA table_info("+name+")",new List<object>());
   foreach(var c in cols){var cn=(string)c["name"];var ty=((string)c["type"]??"").ToUpperInvariant();t.Cols.Add(cn);t.Type[cn]=ty;if(ty=="BLOB")t.Blobs.Add(cn);if(cn=="rev")t.Rev=true;if(cn=="company_id")t.Company=true;}
   t.Pk=cols.Where(c=>Convert.ToInt64(c["pk"])>0).OrderBy(c=>Convert.ToInt64(c["pk"])).Select(c=>(string)c["name"]).ToList();
   tables[name]=t;
  }
 }
 Tbl Tb(string name){Tbl t;if(String.IsNullOrEmpty(name)||name=="meta"||!tables.TryGetValue(name,out t))throw new HakDbException("bad-request","Bảng không được phép: "+name);return t;}
 void ChkCol(Tbl t,string c,string table){if(!Ident.IsMatch(c)||!t.Cols.Contains(c))throw new HakDbException("bad-request","Cột không có trong "+table+": "+c);}
 void EnsureIdentity(){lock(gate){Run("INSERT OR IGNORE INTO meta(key,value) VALUES('database_id',?)",new List<object>{Guid.NewGuid().ToString("D")});}}
 public string Meta(string key){lock(gate){var r=Rows("SELECT value FROM meta WHERE key=?",new List<object>{key});return r.Count>0?(string)r[0]["value"]:null;}}
 public void SetMeta(string key,string value){lock(gate){Run("INSERT INTO meta(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value",new List<object>{key,value});}}
 /* Kích hoạt SQLite làm nguồn chính: chỉ khi toàn vẹn đạt, chưa kích hoạt và số bản ghi từng bảng khớp expected. */
 public Dictionary<string,object> Activate(Dictionary<string,object> expected){
  if(Meta("active_backend")=="sqlite")throw new HakDbException("bad-request","Cơ sở dữ liệu đã được kích hoạt");
  var chk=Check();if(!(bool)chk["ok"])throw new HakDbException("bad-request","Kiểm tra toàn vẹn chưa đạt, không kích hoạt");
  if(expected==null||expected.Count==0)throw new HakDbException("bad-request","Thiếu số bản ghi cần đối chiếu (expected)");
  var counts=Counts();var diff=new List<object>();
  foreach(var kv in expected){object a;bool has=counts.TryGetValue(kv.Key,out a);if(!has||Convert.ToInt64(a)!=Convert.ToInt64(kv.Value))diff.Add(new Dictionary<string,object>{{"table",kv.Key},{"expected",Convert.ToInt64(kv.Value)},{"actual",has?a:null}});}
  if(diff.Count>0)throw new HakDbException("bad-request","Số bản ghi không khớp nguồn, không kích hoạt").With("diff",diff);
  SetMeta("active_backend","sqlite");SetMeta("activated_at",DateTime.UtcNow.ToString("o"));
  try{OwnershipBackfill(Path.Combine(Path.GetDirectoryName(File),"backups"));}catch(Exception e){Console.Error.WriteLine("ownership backfill: "+e.Message);}
  return new Dictionary<string,object>{{"active",true},{"counts",counts}};
 }
 public Dictionary<string,object> Deactivate(){lock(gate){Run("DELETE FROM meta WHERE key='active_backend'",new List<object>());}SetMeta("deactivated_at",DateTime.UtcNow.ToString("o"));return new Dictionary<string,object>{{"active",false}};}
 public Dictionary<string,object> Reset(){
  if(Meta("active_backend")=="sqlite")throw new HakDbException("bad-request","Đang là nguồn chính, không được làm sạch. Hãy quay lui (deactivate) trước.");
  lock(gate){Exec("BEGIN IMMEDIATE");try{Exec("PRAGMA defer_foreign_keys=ON");foreach(var n in tables.Keys.ToList()){if(n=="meta"||n=="audit_log"||n=="sqlite_sequence")continue;Exec("DELETE FROM "+n);}Exec("DELETE FROM meta WHERE key LIKE 'own|%' OR key LIKE 'ownc|%' OR key IN ('own.journal.v1','own.backup.v1','own.disabled.v1')");Exec("COMMIT");}catch{try{Exec("ROLLBACK");}catch{}throw;}}
  return new Dictionary<string,object>{{"reset",true}};
 }
 public int SchemaVersion(){return Int32.Parse(Meta("schema_version"));}
 static Dictionary<string,object> D(object o){return o as Dictionary<string,object>;}
 static object[] A(object o){var arr=o as object[];if(arr!=null)return arr;var l=o as System.Collections.ArrayList;if(l!=null)return l.ToArray();return null;}
 /* Data Ownership: OWNER_UNKNOWN và giao diện không dùng ở thời điểm chạy => từ chối mặc định cho phiên giới hạn công ty (kể cả quản trị công ty). record_versions chưa có chuỗi owner đã kiểm chứng (record_id không có khóa ngoại, loại bản ghi chưa xác minh). */

 /* ===== Data Ownership cho batches / batch_files / attachments (đường /db/query, /db/tx) =====
    Chủ sở hữu ghi trong meta (khóa 'own|<bảng>|<id>|<công ty>'; bảng meta không lộ ra API). Chỉ có hiệu lực khi SQLite là nguồn chính VÀ đã chạy backfill (meta 'own.journal.v1'); bỏ journal = quay lui về hành vi cũ.
    Nguồn xác định (có căn cứ nghiệp vụ, không gán theo người đăng nhập cho dữ liệu cũ):
      batches: chứng từ đã phát hành (issued) tham chiếu đợt (type + batch=fileName); đúng một công ty => DETERMINED; nhiều công ty => CONFLICT (cách ly); không có => UNKNOWN (cách ly, giữ nguyên).
      batch_files: kế thừa batches.  attachments: các hợp đồng/tờ khai có owner đã xác minh tham chiếu mã tệp (mảng *Files); các công ty đó cùng là chủ (tệp địa chỉ theo nội dung).
    Bản ghi MỚI ghi bởi phiên đã xác thực (công ty đang làm việc) được đóng dấu chủ sở hữu ngay trong giao dịch. */
 const string OwnJournal="own.journal.v1";
 const string OwnConflict="*conflict";
 static bool IsOwnedLegacy(string t){return t=="batches"||t=="batch_files"||t=="attachments";}
 static string OwnEntity(string table){return table=="batch_files"?"batches":table;}
 /* Bảo đảm đã có journal trước khi áp dụng (DB được kích hoạt bằng đường nào cũng vậy). Không gọi trong giao dịch đang mở. */
 public void OwnEnsure(){
  if(Meta("active_backend")!="sqlite"||Meta(OwnJournal)!=null||Meta("own.disabled.v1")!=null)return;
  try{OwnershipBackfill(Path.Combine(Path.GetDirectoryName(File),"backups"));}
  catch(Exception e){Console.Error.WriteLine("ownership backfill: "+e.Message);throw new HakDbException("scope","Chưa xác định được chủ sở hữu dữ liệu đợt/tệp; từ chối truy cập có phạm vi cho đến khi hoàn tất (thử lại hoặc kiểm tra thư mục sao lưu).");} // đóng khi lỗi, không mở
 }
 bool OwnEnforced(){return Meta("active_backend")=="sqlite"&&Meta(OwnJournal)!=null;}
 static string OwnKey(string entity,string id,string company){return "own|"+entity+"|"+id+"|"+company;}
 /* L11: mã công ty không chứa '|' nên phần sau tiền tố của khóa 'own|thực thể|id|công ty' chỉ hợp lệ khi không còn '|': id 'T' không nhận nhầm khóa của id 'T|x'. */
 public static bool ValidOwnerId(string c){return !String.IsNullOrEmpty(c)&&c==c.Trim()&&c.Length<=64&&c.IndexOf('|')<0&&c.IndexOf('%')<0&&!c.Any(ch=>Char.IsControl(ch));}
 static string EncId(string id){return id.Replace("%","%25").Replace("|","%7C");}
 List<string> OwnKeysOf(string entity,string id){
  var prefix="own|"+entity+"|"+id+"|";
  var r=Rows("SELECT key FROM meta WHERE substr(key,1,?)=?",new List<object>{(long)prefix.Length,prefix});
  return r.Select(x=>(string)x["key"]).Where(k=>k.IndexOf('|',prefix.Length)<0).ToList();
 }
 List<string> OwnersOf(string entity,string id){
  var prefix="own|"+entity+"|"+id+"|";
  return OwnKeysOf(entity,id).Select(k=>k.Substring(prefix.Length)).ToList();
 }
 static bool OwnedBy(List<string> owners,List<string> scope){return scope!=null&&owners.Any(o=>o!=OwnConflict&&scope.Contains(o));}
 void OwnStamp(string entity,string id,string company){if(!ValidOwnerId(company)&&company!=OwnConflict)throw new HakDbException("scope","Mã công ty không hợp lệ để ghi chủ sở hữu");Run("INSERT OR IGNORE INTO meta(key,value) VALUES(?,?)",new List<object>{OwnKey(entity,id,company),"stamped"});}
 void OwnDropAll(string entity,string id){foreach(var k in OwnKeysOf(entity,id))Run("DELETE FROM meta WHERE key=?",new List<object>{k});}
 string OwnCond(string table,List<string> scope){
  if(scope.Count==0)return "0";
  var idcol=table=="batch_files"?"batch_id":"id";var ent=OwnEntity(table);
  return "EXISTS (SELECT 1 FROM meta m WHERE m.key IN ("+String.Join(",",scope.Select(x=>"'own|"+ent+"|'||"+table+"."+idcol+"||'|'||?"))+"))";
 }
 /* Kiểm soát ghi trên đường cũ. Trả true nếu thao tác đã được xử lý hoàn toàn (không chạy tiếp). */
 bool OwnGuardPut(Tbl t,string table,Dictionary<string,object> row,Dictionary<string,object> k,long? cur,List<string> scope,out Dictionary<string,object> done){
  done=null;var ent=OwnEntity(table);string active=scope.Count==1?scope[0]:null;
  if(table=="batch_files"){
   var par=Convert.ToString(row["batch_id"]);
   if(!OwnedBy(OwnersOf("batches",par),scope))throw new HakDbException("scope","Đợt thuộc công ty ngoài phạm vi hoặc chưa xác định chủ sở hữu").With("table",table);
   return false;
  }
  var id=Convert.ToString(row["id"]);var owners=OwnersOf(ent,id);
  if(cur==null){if(active==null)throw new HakDbException("scope","Không xác định được công ty ghi dữ liệu").With("table",table);return false;} // dấu chủ đóng sau khi INSERT
  if(OwnedBy(owners,scope)){
   if(table=="attachments"&&owners.Any(o=>!scope.Contains(o))){ /* tệp đồng sở hữu: không được đổi nội dung của tệp công ty khác cũng dùng */
    var ex0=Rows("SELECT sha256 FROM attachments WHERE id=?",new List<object>{id});object nb0,sh0;string ps0=null;
    if(row.TryGetValue("bytes",out nb0)){var bd0=D(nb0);object b640;if(bd0!=null&&bd0.TryGetValue("$b64",out b640)&&b640 is string){try{ps0=BitConverter.ToString(SHA256.Create().ComputeHash(Convert.FromBase64String((string)b640))).Replace("-","").ToLowerInvariant();}catch(FormatException){}}}
    bool hasBytes=row.ContainsKey("bytes");bool shaChanged=row.TryGetValue("sha256",out sh0)&&ex0.Count==1&&!String.Equals(Convert.ToString(sh0),Convert.ToString(ex0[0]["sha256"]),StringComparison.OrdinalIgnoreCase);
    foreach(var mc in new[]{"path","mime","size","doc"}){object nv0;if(t.Cols.Contains(mc)&&row.TryGetValue(mc,out nv0)){var cv0=Rows("SELECT "+mc+" AS v FROM attachments WHERE id=?",new List<object>{id});if(cv0.Count==1&&Convert.ToString(cv0[0]["v"])!=Convert.ToString(nv0))throw new HakDbException("scope","Tệp đang đồng sở hữu với công ty khác: không được đổi thuộc tính").With("table",table);}}
    if(shaChanged||(hasBytes&&(ps0==null||ex0.Count!=1||!String.Equals(ps0,Convert.ToString(ex0[0]["sha256"]),StringComparison.OrdinalIgnoreCase))))throw new HakDbException("scope","Tệp đang đồng sở hữu với công ty khác: không được đổi nội dung").With("table",table);
   }
   return false;
  }
  if(table=="attachments"){
   var ex=Rows("SELECT sha256 FROM attachments WHERE id=?",new List<object>{id});
   string provenSha=null;object nbytes;
   if(row.TryGetValue("bytes",out nbytes)){var bd=D(nbytes);object b64;if(bd!=null&&bd.TryGetValue("$b64",out b64)&&b64 is string){try{provenSha=BitConverter.ToString(SHA256.Create().ComputeHash(Convert.FromBase64String((string)b64))).Replace("-","").ToLowerInvariant();}catch(FormatException){}}}
   /* đồng sở hữu chỉ khi máy chủ TỰ băm nội dung gửi lên và khớp bản đã lưu (không tin sha256 do client khai) */
   if(active!=null&&owners.Count>0&&ex.Count==1&&provenSha!=null&&String.Equals(Convert.ToString(ex[0]["sha256"]),provenSha,StringComparison.OrdinalIgnoreCase)&&!owners.Contains(OwnConflict)){
    OwnStamp(ent,id,active);done=new Dictionary<string,object>{{"table",table},{"key",id},{"rev",null},{"created",false}};return true;} // cùng nội dung: thêm đồng sở hữu, không đổi dữ liệu
  }
  throw new HakDbException("scope","Bản ghi thuộc công ty ngoài phạm vi hoặc chưa xác định chủ sở hữu").With("table",table);
 }
 List<string> OwnTargets(Tbl t,string table,string wsql,List<object> wargs){
  return Rows("SELECT "+(table=="batch_files"?"batch_id":"id")+" AS i FROM "+table+" WHERE "+wsql,wargs).Select(x=>Convert.ToString(x["i"])).ToList();
 }
 public Dictionary<string,object> OwnershipBackfill(string backupDir){
  lock(gate){
   Run("DELETE FROM meta WHERE key='own.disabled.v1'",new List<object>());
   var ser=new JavaScriptSerializer{MaxJsonLength=int.MaxValue};
   // 1) batches ← issued
   var byBatch=new Dictionary<string,HashSet<string>>();
   foreach(var r in Rows("SELECT company_id,doc FROM issued",new List<object>())){
    var cid=r["company_id"] as string;if(String.IsNullOrWhiteSpace(cid))continue;
    Dictionary<string,object> d=null;try{d=D(ser.DeserializeObject((string)r["doc"]));}catch(Exception){}if(d==null)continue; /* doc hỏng: bỏ qua, không chặn backfill */
    object b,ty;if(!d.TryGetValue("batch",out b)||b==null)continue;d.TryGetValue("type",out ty);
    var key=Convert.ToString(ty)+"|"+Convert.ToString(b);
    HashSet<string> set;if(!byBatch.TryGetValue(key,out set))byBatch[key]=set=new HashSet<string>();set.Add(cid);
   }
   var plan=new List<string[]>();int dB=0,cB=0,uB=0,dA=0,uA=0;
   foreach(var b in Rows("SELECT id,type,filename FROM batches",new List<object>())){
    var id=(string)b["id"];if(OwnersOf("batches",id).Count>0)continue;
    var key=Convert.ToString(b["type"])+"|"+Convert.ToString(b["filename"]);HashSet<string> set;
    if(!byBatch.TryGetValue(key,out set)){uB++;continue;}
    if(set.Count==1){plan.Add(new[]{"batches",id,set.First(),"migrated"});dB++;}else{plan.Add(new[]{"batches",id,OwnConflict,"conflict"});cB++;}
   }
   // 2) attachments ← hợp đồng / tờ khai có owner xác minh (bên xuất nội bộ), mã tệp trong mảng *Files
   var byAtt=new Dictionary<string,HashSet<string>>();
   Action<object,HashSet<string>> collect=null;
   collect=(o,ids)=>{
    var dd=D(o);if(dd!=null){foreach(var kv in dd){var l=kv.Value as System.Collections.IList;
      if(kv.Key.EndsWith("Files",StringComparison.Ordinal)&&l!=null){foreach(var x in l){var sx=x as string;if(!String.IsNullOrEmpty(sx))ids.Add(sx);}}
      else if(kv.Value!=null)collect(kv.Value,ids);}return;}
    var ll=o as System.Collections.IList;if(ll!=null)foreach(var x in ll)collect(x,ids);
   };
   foreach(var tb in new[]{"contracts","contract_details","contract_addenda","customs_decls","customs_supplements","customs_payments"}){
    foreach(var r in Rows("SELECT doc,"+ContractOwnerExpr(tb)+" AS owner FROM "+tb,new List<object>())){
     var owner=r["owner"] as string;if(String.IsNullOrEmpty(owner))continue;
     var ids=new HashSet<string>();try{collect(ser.DeserializeObject((string)r["doc"]),ids);}catch(Exception){continue;}
     foreach(var i in ids){HashSet<string> set;if(!byAtt.TryGetValue(i,out set))byAtt[i]=set=new HashSet<string>();set.Add(owner);}
    }
   }
   foreach(var a in Rows("SELECT id FROM attachments",new List<object>())){
    var id=(string)a["id"];HashSet<string> set;
    if(!byAtt.TryGetValue(id,out set)){if(OwnersOf("attachments",id).Count==0)uA++;continue;}
    foreach(var c in set)if(!OwnersOf("attachments",id).Contains(c)){plan.Add(new[]{"attachments",id,c,"migrated"});}
    dA++;
   }
   string backup=null;
   if(plan.Count>0&&Meta("own.backup.v1")==null&&!String.IsNullOrEmpty(backupDir)){
    backup=Path.Combine(backupDir,"pre-ownership-"+DateTime.UtcNow.ToString("yyyyMMddHHmmss")+".db");Backup(backup);SetMeta("own.backup.v1",backup);
   }
   if(plan.Count>0){
    Exec("BEGIN IMMEDIATE");
    try{foreach(var p in plan)Run("INSERT OR IGNORE INTO meta(key,value) VALUES(?,?)",new List<object>{OwnKey(p[0],p[1],p[2]),p[3]});Exec("COMMIT");}
    catch{try{Exec("ROLLBACK");}catch{}throw;}
   }
   Exec("BEGIN IMMEDIATE");try{CatalogStampFromStore();Exec("COMMIT");}catch{try{Exec("ROLLBACK");}catch{}throw;}
   var res=new Dictionary<string,object>{{"batchesDetermined",dB},{"batchesConflict",cB},{"batchesUnknown",uB},{"attachmentsDetermined",dA},{"attachmentsUnknown",uA},{"written",plan.Count},{"backup",backup}};
   SetMeta(OwnJournal,new JavaScriptSerializer().Serialize(new Dictionary<string,object>{{"at",DateTime.UtcNow.ToString("o")},{"result",res}}));
   return res;
  }
 }
 /* Quay lui: bỏ toàn bộ dấu chủ sở hữu và journal => đường cũ trở về hành vi trước migration (dữ liệu không bị đổi). */
 public void OwnershipRollback(){lock(gate){Run("DELETE FROM meta WHERE key LIKE 'own|%' OR key LIKE 'ownc|%' OR key IN ('own.journal.v1','own.backup.v1')",new List<object>());SetMeta("own.disabled.v1",DateTime.UtcNow.ToString("o"));}}

 /* Kiểm kê CHỈ SỐ LƯỢNG (không nội dung) theo bảng và công ty, dùng cho --ownership-inventory trên BẢN SAO cách ly. */
 public Dictionary<string,object> OwnershipCounts(){
  lock(gate){
   var res=new Dictionary<string,object>();
   foreach(var ent in new[]{"batches","attachments"}){
    var per=new SortedDictionary<string,object>(StringComparer.Ordinal);long det=0,unk=0,conf=0,total=0;
    foreach(var r in Rows("SELECT id FROM "+ent,new List<object>())){
     total++;var own=OwnersOf(ent,Convert.ToString(r["id"]));
     if(own.Count==0)unk++;else if(own.Contains(OwnConflict))conf++;else{det++;foreach(var c in own)per[c]=(per.ContainsKey(c)?Convert.ToInt64(per[c]):0L)+1;}
    }
    res[ent]=new Dictionary<string,object>{{"total",total},{"determined",det},{"unknown",unk},{"conflict",conf},{"byCompany",per}};
   }
   var cat=Rows("SELECT val FROM kv WHERE key=?",new List<object>{CatalogKey});
   var blob=cat.Count==1?CatParse(Convert.ToString(cat[0]["val"])):null;var own2=CatalogOwners(blob);
   Func<Dictionary<string,HashSet<string>>,Dictionary<string,object>> sum=map=>{
    var per=new SortedDictionary<string,object>(StringComparer.Ordinal);long single=0,multi=0,shared=0;
    foreach(var kv in map){if(kv.Value.Count==0)shared++;else{if(kv.Value.Count==1)single++;else multi++;foreach(var c in kv.Value)per[c]=(per.ContainsKey(c)?Convert.ToInt64(per[c]):0L)+1;}}
    return new Dictionary<string,object>{{"total",(long)map.Count},{"singleCompany",single},{"multiCompany",multi},{"shared",shared},{"byCompany",per}};
   };
   res["catalogContracts"]=sum(own2.Contract);res["catalogCustoms"]=sum(own2.Decl);
   res["catalogParsed"]=blob!=null||cat.Count==0;
   return res;
  }
 }
 /* Quy trình xác minh có kiểm soát: báo cáo bản ghi chưa xác định / mâu thuẫn và gán owner thủ công (chỉ tài khoản toàn quyền, có step-up, ghi nhật ký). */
 public Dictionary<string,object> OwnershipReport(List<string> allowed=null){
  lock(gate){
   var ser=new JavaScriptSerializer{MaxJsonLength=int.MaxValue};
   var byBatch=new Dictionary<string,HashSet<string>>();
   foreach(var r in Rows("SELECT company_id,doc FROM issued",new List<object>())){
    var cid=r["company_id"] as string;if(String.IsNullOrWhiteSpace(cid))continue;
    Dictionary<string,object> d=null;try{d=D(ser.DeserializeObject((string)r["doc"]));}catch(Exception){}if(d==null)continue;
    object b,ty;if(!d.TryGetValue("batch",out b)||b==null)continue;d.TryGetValue("type",out ty);
    var key=Convert.ToString(ty)+"|"+Convert.ToString(b);HashSet<string> set;if(!byBatch.TryGetValue(key,out set))byBatch[key]=set=new HashSet<string>();set.Add(cid);
   }
   var bl=new List<object>();var al=new List<object>();
   foreach(var r in Rows("SELECT id,type,filename FROM batches ORDER BY id LIMIT 100000",new List<object>())){
    var id=Convert.ToString(r["id"]);var own=OwnersOf("batches",id);string state=own.Count==0?"unknown":own.Contains(OwnConflict)?"conflict":null;if(state==null)continue;
    HashSet<string> c;byBatch.TryGetValue(Convert.ToString(r["type"])+"|"+Convert.ToString(r["filename"]),out c);
    if(allowed!=null&&state=="conflict"&&(c==null||!c.Any(x=>allowed.Contains(x))))continue;
    bl.Add(new Dictionary<string,object>{{"id",id},{"state",state},{"type",r["type"]},{"filename",r["filename"]},{"candidates",c==null?new List<object>():c.Where(x=>allowed==null||allowed.Contains(x)).Cast<object>().ToList()}});
    if(bl.Count>=500)break;
   }
   foreach(var r in Rows("SELECT id,mime,size FROM attachments ORDER BY id LIMIT 100000",new List<object>())){
    var id=Convert.ToString(r["id"]);var own=OwnersOf("attachments",id);if(own.Count>0)continue;
    al.Add(new Dictionary<string,object>{{"id",id},{"state","unknown"},{"mime",r["mime"]},{"size",r["size"]}});
    if(al.Count>=500)break;
   }
   return new Dictionary<string,object>{{"enforced",OwnEnforced()},{"journal",Meta(OwnJournal)},{"batches",bl},{"attachments",al}};
  }
 }
 HashSet<string> BatchCandidates(string type,string filename){
  var set=new HashSet<string>();
  foreach(var r in Rows("SELECT company_id,doc FROM issued WHERE company_id IS NOT NULL",new List<object>())){
   Dictionary<string,object> d=null;try{d=D(CatJson.DeserializeObject((string)r["doc"]));}catch(Exception){}if(d==null)continue;
   object b,ty;if(!d.TryGetValue("batch",out b)||b==null)continue;d.TryGetValue("type",out ty);
   if(Convert.ToString(b)==filename&&Convert.ToString(ty)==type)set.Add(Convert.ToString(r["company_id"]));
  }
  return set;
 }
 public Dictionary<string,object> OwnershipAssign(string entity,string id,string company,string actor,string reason,List<string> allowedCompanies){
  if(entity!="batches"&&entity!="attachments")throw new HakDbException("bad-request","Chỉ gán owner cho batches hoặc attachments");
  if(String.IsNullOrWhiteSpace(id)||String.IsNullOrWhiteSpace(company)||company!=company.Trim()||company==OwnConflict||!ValidOwnerId(company))throw new HakDbException("bad-request","Thiếu mã bản ghi hoặc công ty");
  if(String.IsNullOrWhiteSpace(reason))throw new HakDbException("bad-request","Cần ghi căn cứ xác minh");
  if(reason.Trim().Length<8)throw new HakDbException("bad-request","Căn cứ xác minh quá ngắn");
  if(allowedCompanies!=null&&!allowedCompanies.Contains(company))throw new HakDbException("scope","Công ty không thuộc danh sách được cấp phép");
  if(!OwnEnforced())throw new HakDbException("bad-request","Ràng buộc chủ sở hữu chưa áp dụng");
  lock(gate){
   if(Rows("SELECT 1 AS x FROM "+entity+" WHERE id=?",new List<object>{id}).Count==0)throw new HakDbException("bad-request","Không có bản ghi "+id);
   Exec("BEGIN IMMEDIATE");
   try{
    var cur=OwnersOf(entity,id);
    if(entity=="batches"&&cur.Contains(OwnConflict)){var bt=Rows("SELECT type,filename FROM batches WHERE id=?",new List<object>{id});var cands=BatchCandidates(Convert.ToString(bt[0]["type"]),Convert.ToString(bt[0]["filename"]));if(cands.Count>0&&!cands.Contains(company))throw new HakDbException("bad-request","Đợt mâu thuẫn chỉ được gán cho một trong các công ty đã phát hành đợt này");}
    if(cur.Any(o=>o!=OwnConflict))throw new HakDbException("bad-request","Bản ghi đã có chủ sở hữu; chỉ gán cho bản ghi chưa xác định hoặc mâu thuẫn");
    if(cur.Contains(OwnConflict))Run("DELETE FROM meta WHERE key=?",new List<object>{OwnKey(entity,id,OwnConflict)});
    Run("INSERT OR IGNORE INTO meta(key,value) VALUES(?,?)",new List<object>{OwnKey(entity,id,company),"verified"});
    Run("INSERT INTO audit_log(at,actor,company_id,action,entity,entity_id,field,before,after,reason) VALUES(?,?,?,?,?,?,?,?,?,?)",new List<object>{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),actor,company,"ownership-assign",entity,id,"owner",String.Join(",",cur),company,reason});
    Exec("COMMIT");
   }catch{try{Exec("ROLLBACK");}catch{}throw;}
  }
  return new Dictionary<string,object>{{"entity",entity},{"id",id},{"owner",company}};
 }

 /* ===== L3: Danh mục dùng chung (hak.catalog.v1) nhưng hợp đồng / tờ khai gắn công ty được cách ly theo quan hệ nghiệp vụ =====
    Công ty liên quan của một hợp đồng = công ty của các khách hàng NỘI BỘ (customers[].companyId) đứng ở bên xuất / ủy thác / mua / bán / nhận / giao (đúng quy tắc app.catalog.companyIdsOf).
    Tờ khai thừa kế từ hợp đồng (contractId). Không có công ty nội bộ nào liên quan = dữ liệu dùng chung (không cách ly).
    Máy chủ (không tin client): đọc => lọc bỏ mục của công ty ngoài phạm vi đọc; ghi => từ chối thay đổi mục ngoài phạm vi ghi, giữ nguyên mục ẩn.
    Dấu chủ (meta 'ownc|contracts|<id>' + '|<công ty>', 'ownc|decls|...') là chỉ mục dẫn xuất từ khối Danh mục, dựng lại mỗi lần lưu. */
 const string CatalogKey="hak.catalog.v1";
 [ThreadStatic] public static string AuditActor; /* tên đăng nhập của phiên đang xử lý (do HAKDocs đặt cho mỗi yêu cầu) */
 static readonly string[] PartyFields=new[]{"exporterId","principalId","buyerId","sellerId","customerId","deliverId"};
 static readonly JavaScriptSerializer CatJson=new JavaScriptSerializer{MaxJsonLength=int.MaxValue};
 static Dictionary<string,object> CatParse(string val){try{return D(CatJson.DeserializeObject(val));}catch(Exception){return null;}}
 static string Canon(object o){
  var d=D(o);if(d!=null)return "{"+String.Join(",",d.Keys.OrderBy(k=>k,StringComparer.Ordinal).Select(k=>CatJson.Serialize(k)+":"+Canon(d[k])))+"}";
  var a=A(o);if(a!=null)return "["+String.Join(",",a.Select(x=>Canon(x)))+"]";
  return CatJson.Serialize(o);
 }
 sealed class CatOwners{public Dictionary<string,HashSet<string>> Contract=new Dictionary<string,HashSet<string>>();public Dictionary<string,HashSet<string>> Decl=new Dictionary<string,HashSet<string>>();}
 static CatOwners CatalogOwners(Dictionary<string,object> blob,Dictionary<string,HashSet<string>> extraContracts=null){
  var o=new CatOwners();if(blob==null)return o;
  var co=new Dictionary<string,string>();
  object cs;if(blob.TryGetValue("customers",out cs)){var ca=A(cs);if(ca!=null)foreach(var x in ca){var c=D(x);if(c==null)continue;object id,cid;if(c.TryGetValue("id",out id)&&c.TryGetValue("companyId",out cid)){var si=id as string;var sc=cid as string;if(!String.IsNullOrEmpty(si)&&!String.IsNullOrEmpty(sc))co[si]=sc;}}}
  Action<HashSet<string>,Dictionary<string,object>> take=(set,d)=>{foreach(var f in PartyFields){object v;if(d.TryGetValue(f,out v)){var sv=v as string;string c2;if(!String.IsNullOrEmpty(sv)&&co.TryGetValue(sv,out c2))set.Add(c2);}}};
  object ct;if(blob.TryGetValue("contracts",out ct)){var ca=A(ct);if(ca!=null)foreach(var x in ca){var c=D(x);if(c==null)continue;object id;if(!c.TryGetValue("id",out id)||!(id is string))continue;
    var set=new HashSet<string>();take(set,c);object dl;if(c.TryGetValue("details",out dl)){var da=A(dl);if(da!=null)foreach(var y in da){var dd=D(y);if(dd==null)continue;object dv;if(dd.TryGetValue("deliverId",out dv)){var sv=dv as string;string c2;if(!String.IsNullOrEmpty(sv)&&co.TryGetValue(sv,out c2))set.Add(c2);}}}
    o.Contract[(string)id]=set;}}
  object cu;if(blob.TryGetValue("customs",out cu)){var ca=A(cu);if(ca!=null)foreach(var x in ca){var c=D(x);if(c==null)continue;object id,cid;if(!c.TryGetValue("id",out id)||!(id is string))continue;
    HashSet<string> set=null;if(c.TryGetValue("contractId",out cid)&&cid is string&&!o.Contract.TryGetValue((string)cid,out set)&&extraContracts!=null)extraContracts.TryGetValue((string)cid,out set);
    o.Decl[(string)id]=set==null?new HashSet<string>():new HashSet<string>(set);}}
  return o;
 }
 static bool CatVisible(HashSet<string> set,List<string> scope){return set==null||set.Count==0||set.Any(c=>scope.Contains(c));}
 /* Lọc khối Danh mục theo phạm vi đọc. scope null = không giới hạn. */
 internal static string CatalogFilterForRead(string val,List<string> scope){
  if(scope==null||val==null)return val;
  var blob=CatParse(val);if(blob==null)return "{}"; /* không phân tích được: không trả nguyên văn cho phiên có phạm vi */
  var own=CatalogOwners(blob);bool changed=false;
  Action<string,Dictionary<string,HashSet<string>>> filt=(arrKey,map)=>{
   object arr;if(!blob.TryGetValue(arrKey,out arr))return;var a=A(arr);if(a==null)return;
   var keep=new List<object>();
   foreach(var x in a){var d=D(x);object id;HashSet<string> set=null;if(d!=null&&d.TryGetValue("id",out id)&&id is string)map.TryGetValue((string)id,out set);if(CatVisible(set,scope))keep.Add(x);else changed=true;}
   if(keep.Count!=a.Length)blob[arrKey]=keep.ToArray();
  };
  filt("contracts",own.Contract);filt("customs",own.Decl);
  return changed?CatJson.Serialize(blob):val;
 }
 /* Kiểm tra + hợp nhất khi phiên có phạm vi GHI ghi khối Danh mục. Trả về giá trị sẽ lưu. */
 string CatalogGuardWrite(string newVal,List<string> scope){
  var nb=CatParse(newVal);if(nb==null)throw new HakDbException("scope","Khối Danh mục không hợp lệ (phải là đối tượng JSON) nên không được ghi bởi phiên có phạm vi").With("table","kv");
  var oldRows=Rows("SELECT val FROM kv WHERE key=?",new List<object>{CatalogKey});
  var ob=oldRows.Count==1?CatParse((string)oldRows[0]["val"]):null;if(ob==null)ob=new Dictionary<string,object>();
  var oo=CatalogOwners(ob);var no=CatalogOwners(nb,oo.Contract);bool readd=false; /* tờ khai trỏ tới hợp đồng ẩn vẫn mang chủ của hợp đồng đó */
  Action<string,Dictionary<string,HashSet<string>>,Dictionary<string,HashSet<string>>> check=(arrKey,oMap,nMap)=>{
   object oa,na;ob.TryGetValue(arrKey,out oa);nb.TryGetValue(arrKey,out na);var olds=A(oa)??new object[0];var news=A(na)??new object[0];
   var oldById=new Dictionary<string,object>();foreach(var x in olds){var d=D(x);object id;if(d!=null&&d.TryGetValue("id",out id)&&id is string)oldById[(string)id]=x;}
   var seen=new HashSet<string>();
   var oddOld=new HashSet<string>(StringComparer.Ordinal);foreach(var x in olds){var d=D(x);object id;if(d==null||!d.TryGetValue("id",out id)||!(id is string))oddOld.Add(Canon(x));}
   foreach(var x in news){var d=D(x);object id;
    if(d==null||!d.TryGetValue("id",out id)||!(id is string)){ /* mục không có id chuỗi không có chủ xác định: chỉ giữ nguyên mục cũ, không nhận mục mới */
     if(!oddOld.Contains(Canon(x)))throw new HakDbException("scope","Không được thêm "+arrKey+" thiếu mã định danh dạng chuỗi").With("table","kv");
     continue;}
    var sid=(string)id;seen.Add(sid);
    if(arrKey=="customs"){object cv;if(d.TryGetValue("contractId",out cv)&&cv!=null&&!(cv is string)){object oi0;if(!(oldById.TryGetValue(sid,out oi0)&&Canon(oi0)==Canon(x)))throw new HakDbException("scope","contractId của tờ khai phải là chuỗi").With("table","kv");}}
    HashSet<string> ns;nMap.TryGetValue(sid,out ns);
    object oldItem;
    if(oldById.TryGetValue(sid,out oldItem)){
     if(Canon(oldItem)==Canon(x))continue;
     HashSet<string> os;oMap.TryGetValue(sid,out os);
     if(!CatVisible(os,scope)||!CatVisible(ns,scope))throw new HakDbException("scope","Không được sửa "+arrKey+" của công ty ngoài phạm vi").With("table","kv");
    }else if(!CatVisible(ns,scope))throw new HakDbException("scope","Không được thêm "+arrKey+" thuộc công ty ngoài phạm vi").With("table","kv");
   }
   var kept=new List<object>(news);
   foreach(var kv in oldById){if(seen.Contains(kv.Key))continue;HashSet<string> os;oMap.TryGetValue(kv.Key,out os);if(!CatVisible(os,scope)){kept.Add(kv.Value);readd=true;}}
   if(kept.Count!=news.Length)nb[arrKey]=kept.ToArray();
  };
  check("contracts",oo.Contract,no.Contract);check("customs",oo.Decl,no.Decl);
  /* Chủ sở hữu suy ra từ customers[].companyId: không được đổi/xóa/trùng id để chuyển chủ của hợp đồng/tờ khai ngoài phạm vi */
  var fo=CatalogOwners(nb,oo.Contract);
  /* Gắn khách hàng với công ty trong luồng TẠO MỚI: hợp đồng dùng chung hiện có được phép thành của công ty chỉ khi chính hợp đồng được sửa trong lần ghi này VÀ mọi khách có công ty mà hợp đồng trỏ tới là khách MỚI (chưa có trong khối cũ). Đổi companyId của khách đã có, hoặc đổi hợp đồng không liên quan, vẫn bị chặn. */
  var oldCustIds=new HashSet<string>(StringComparer.Ordinal);var newCustCo=new Dictionary<string,string>(StringComparer.Ordinal);
  {object oc;if(ob.TryGetValue("customers",out oc)){var oca=A(oc);if(oca!=null)foreach(var x in oca){var d=D(x);object id;if(d!=null&&d.TryGetValue("id",out id)&&id is string)oldCustIds.Add((string)id);}}
   object nc;if(nb.TryGetValue("customers",out nc)){var nca=A(nc);if(nca!=null)foreach(var x in nca){var d=D(x);object id,cid;if(d!=null&&d.TryGetValue("id",out id)&&id is string&&d.TryGetValue("companyId",out cid)&&cid is string&&((string)cid).Length>0)newCustCo[(string)id]=(string)cid;}}}
  var allowedClaim=new HashSet<string>(StringComparer.Ordinal);
  {object oct,nct;ob.TryGetValue("contracts",out oct);nb.TryGetValue("contracts",out nct);var oldC=new Dictionary<string,string>(StringComparer.Ordinal);foreach(var x in A(oct)??new object[0]){var d=D(x);object id;if(d!=null&&d.TryGetValue("id",out id)&&id is string)oldC[(string)id]=Canon(x);}
   foreach(var x in A(nct)??new object[0]){var d=D(x);object id;if(d==null||!d.TryGetValue("id",out id)||!(id is string))continue;string oc2;if(!oldC.TryGetValue((string)id,out oc2)||oc2==Canon(x))continue;
    var refs=new List<string>();foreach(var f in PartyFields){object v;if(d.TryGetValue(f,out v)&&v is string)refs.Add((string)v);}
    object dl;if(d.TryGetValue("details",out dl))foreach(var y in A(dl)??new object[0]){var dd=D(y);object dv;if(dd!=null&&dd.TryGetValue("deliverId",out dv)&&dv is string)refs.Add((string)dv);}
    if(refs.Where(r=>newCustCo.ContainsKey(r)).All(r=>!oldCustIds.Contains(r)))allowedClaim.Add((string)id);}}
  var declContract=new Dictionary<string,string>(StringComparer.Ordinal);
  {object ncu;if(nb.TryGetValue("customs",out ncu))foreach(var x in A(ncu)??new object[0]){var d=D(x);object id,cid;if(d!=null&&d.TryGetValue("id",out id)&&id is string&&d.TryGetValue("contractId",out cid)&&cid is string)declContract[(string)id]=(string)cid;}}
  var claimed=new List<string>();
  Action<Dictionary<string,HashSet<string>>,Dictionary<string,HashSet<string>>,bool> fin=(oMap,fMap,isDecl)=>{
   foreach(var kv in oMap){HashSet<string> fs;fMap.TryGetValue(kv.Key,out fs);
    if(!CatVisible(kv.Value,scope)){if(fs==null||!kv.Value.SetEquals(fs))throw new HakDbException("scope","Không được đổi quan hệ công ty làm thay đổi chủ sở hữu dữ liệu ngoài phạm vi").With("table","kv");}
    else if(fs!=null&&!CatVisible(fs,scope))throw new HakDbException("scope","Không được chuyển dữ liệu sang công ty ngoài phạm vi").With("table","kv");
    else if(fs!=null&&kv.Value.Count==0&&fs.Count>0&&!(isDecl?(declContract.ContainsKey(kv.Key)&&allowedClaim.Contains(declContract[kv.Key])):allowedClaim.Contains(kv.Key)))throw new HakDbException("scope","Không được gán khách dùng chung cho một công ty (làm hợp đồng/tờ khai dùng chung thành riêng); dùng chức năng gán chủ sở hữu có xác thực.").With("table","kv");
    else if(fs!=null&&kv.Value.Count==0&&fs.Count>0)claimed.Add((isDecl?"customs_decl":"contract")+"|"+kv.Key+"|"+String.Join(",",fs.OrderBy(c=>c,StringComparer.Ordinal))); /* gắn khách MỚI với công ty (đã được phép): ghi nhật ký */
    else if(fs!=null&&kv.Value.Count>0&&fs.Count==0)throw new HakDbException("scope","Không được xóa hoặc bỏ liên kết khách hàng làm hợp đồng/tờ khai của công ty thành dữ liệu dùng chung").With("table","kv");}
  };
  fin(oo.Contract,fo.Contract,false);fin(oo.Decl,fo.Decl,true);
  foreach(var cl in claimed){var cp=cl.Split('|');Run("INSERT INTO audit_log(at,actor,company_id,action,entity,entity_id,field,before,after,reason) VALUES(?,?,?,?,?,?,?,?,?,?)",new List<object>{DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),AuditActor??"native",scope.Count==1?scope[0]:null,"CATALOG_CLAIM_SHARED",cp[0],cp[1],"owner","shared",cp[2],"Gắn khách hàng mới với công ty trong luồng tạo mới (dữ liệu dùng chung trở thành của công ty)"});}
  return readd?CatJson.Serialize(nb):newVal;
 }
 /* Xóa khóa Danh mục chỉ khi không còn mục nào ngoài phạm vi ghi. */
 void CatalogGuardDelete(List<string> scope){
  var oldRows=Rows("SELECT val FROM kv WHERE key=?",new List<object>{CatalogKey});if(oldRows.Count==0)return;
  var ob=CatParse((string)oldRows[0]["val"]);if(ob==null)throw new HakDbException("scope","Khối Danh mục không đọc được; không được xóa").With("table","kv");var oo=CatalogOwners(ob);
  foreach(var set in oo.Contract.Values.Concat(oo.Decl.Values))if(!CatVisible(set,scope))throw new HakDbException("scope","Danh mục còn hợp đồng/tờ khai của công ty ngoài phạm vi; không được xóa").With("table","kv");
 }
 /* Dựng lại dấu chủ từ khối Danh mục (chỉ mục dẫn xuất): xóa dấu thừa, thêm dấu thiếu. */
 void CatalogStamp(string val){
  var blob=val==null?null:CatParse(val);if(val!=null&&blob==null)return; /* không xóa dấu chủ khi khối hỏng */
  var own=CatalogOwners(blob);
  var want=new HashSet<string>(StringComparer.Ordinal);
  Action<string,Dictionary<string,HashSet<string>>> add=(kind,map)=>{foreach(var kv in map){if(kv.Value.Count==0)continue;want.Add("ownc|"+kind+"|"+EncId(kv.Key));foreach(var c in kv.Value)want.Add("ownc|"+kind+"|"+EncId(kv.Key)+"|"+c);}};
  add("contracts",own.Contract);add("decls",own.Decl);
  var have=new HashSet<string>(Rows("SELECT key FROM meta WHERE substr(key,1,5)='ownc|'",new List<object>()).Select(r=>(string)r["key"]),StringComparer.Ordinal);
  foreach(var k in have)if(!want.Contains(k))Run("DELETE FROM meta WHERE key=?",new List<object>{k});
  foreach(var k in want)if(!have.Contains(k))Run("INSERT OR IGNORE INTO meta(key,value) VALUES(?,'1')",new List<object>{k});
 }
 void CatalogStampFromStore(){var r=Rows("SELECT val FROM kv WHERE key=?",new List<object>{CatalogKey});CatalogStamp(r.Count==1?(string)r[0]["val"]:null);}
 static bool IsChainTable(string t){return t=="contracts"||t=="contract_details"||t=="contract_addenda"||t=="customs_decls"||t=="customs_supplements"||t=="customs_payments";}
 static string ChainKind(string t){return t=="contracts"||t=="contract_details"||t=="contract_addenda"?"contracts":"decls";}
 static string ChainIdExpr(string t){return t=="contracts"||t=="customs_decls"?t+".id":(t=="contract_details"||t=="contract_addenda")?t+".contract_id":t+".decl_id";}
 static string ChainIdCol(string t){return t=="contracts"||t=="customs_decls"?"id":(t=="contract_details"||t=="contract_addenda")?"contract_id":"decl_id";}
 string ChainCond(string table,List<string> scope){
  var marker="'ownc|"+ChainKind(table)+"|'||replace(replace("+ChainIdExpr(table)+",'%','%25'),'|','%7C')";
  var any="NOT EXISTS (SELECT 1 FROM meta m WHERE m.key="+marker+")";
  if(scope.Count==0)return "("+any+")";
  return "("+any+" OR EXISTS (SELECT 1 FROM meta m WHERE m.key IN ("+String.Join(",",scope.Select(x=>marker+"||'|'||?"))+")))";
 }
 bool ChainWritable(string kind,string id,List<string> scope){
  if(id==null)return true;id=EncId(id);
  if(Rows("SELECT 1 AS x FROM meta WHERE key=?",new List<object>{"ownc|"+kind+"|"+id}).Count==0)return true;
  foreach(var c in scope)if(Rows("SELECT 1 AS x FROM meta WHERE key=?",new List<object>{"ownc|"+kind+"|"+id+"|"+c}).Count>0)return true;
  return false;
 }
 static bool IsOwnerUnknownUnused(string table){return table=="record_versions";}

 /* Data Ownership (quyết định chủ sở hữu): hợp đồng thuộc công ty nội bộ nếu bên xuất (exporter_id) là khách hàng NỘI BỘ có company_id; không có/mâu thuẫn => OWNER_UNKNOWN (từ chối). Bảng con kế thừa theo khóa cấu trúc. Chỉ dùng trên đường nghiêm ngặt. */
 static bool IsContractChain(string table){return table=="contracts"||table=="contract_details"||table=="contract_addenda"||table=="customs_decls"||table=="customs_supplements"||table=="customs_payments";}
 static string ContractOwnerExpr(string table){
  const string viaContract="(SELECT cu.company_id FROM contracts ct JOIN customers cu ON cu.id=ct.exporter_id WHERE ct.id=";
  switch(table){
   case "contracts":return "(SELECT cu.company_id FROM customers cu WHERE cu.id=contracts.exporter_id)";
   case "contract_details":case "contract_addenda":case "customs_decls":return viaContract+table+".contract_id)";
   default:return "(SELECT cu.company_id FROM customs_decls d JOIN contracts ct ON ct.id=d.contract_id JOIN customers cu ON cu.id=ct.exporter_id WHERE d.id="+table+".decl_id)";
  }
 }
 string ContractLinkOwner(string table,Dictionary<string,object> row){
  object v;List<Dictionary<string,object>> r;
  switch(table){
   case "contracts":if(!row.TryGetValue("exporter_id",out v)||v==null)return null;r=Rows("SELECT company_id FROM customers WHERE id=?",new List<object>{v});break;
   case "contract_details":case "contract_addenda":case "customs_decls":if(!row.TryGetValue("contract_id",out v)||v==null)return null;r=Rows("SELECT cu.company_id AS company_id FROM contracts ct JOIN customers cu ON cu.id=ct.exporter_id WHERE ct.id=?",new List<object>{v});break;
   default:if(!row.TryGetValue("decl_id",out v)||v==null)return null;r=Rows("SELECT cu.company_id AS company_id FROM customs_decls d JOIN contracts ct ON ct.id=d.contract_id JOIN customers cu ON cu.id=ct.exporter_id WHERE d.id=?",new List<object>{v});break;
  }
  return r.Count==1?r[0]["company_id"] as string:null;
 }
 string ContractRowOwner(Tbl t,string table,Dictionary<string,object> k){
  var link=table=="contracts"?"exporter_id":(table=="customs_supplements"||table=="customs_payments"?"decl_id":"contract_id");
  var r=Rows("SELECT "+link+" AS l FROM "+table+" WHERE "+KeySql(t),KeyArgs(t,k));
  if(r.Count==0)return null;
  return ContractLinkOwner(table,new Dictionary<string,object>{{link,r[0]["l"]}});
 }
 static bool IsArchiveChild(string table){return table=="archive_data"||table=="archive_tickets";}
 /* H1: bảng con của hồ sơ lưu trữ không có company_id; chủ sở hữu suy ra từ archive_records.company_id (quan hệ cấu trúc, không suy đoán). */
 void ChildScope(string table,string wsql,List<object> wargs,List<string> scope){
  var a=new List<object>(wargs);a.AddRange(scope.Cast<object>());
  var bad=Rows("SELECT COUNT(*) AS n FROM "+table+" WHERE ("+wsql+") AND EXISTS (SELECT 1 FROM archive_records AS owner WHERE owner.id="+table+".record_id AND owner.company_id IS NOT NULL AND owner.company_id NOT IN ("+(scope.Count>0?String.Join(",",scope.Select(x=>"?")):"''")+"))",a);
  if(Convert.ToInt64(bad[0]["n"])>0)throw new HakDbException("scope","Có bản ghi ngoài phạm vi công ty được phép").With("table",table);
 }
 bool InScope(Tbl t,Dictionary<string,object> row,List<string> scope){if(!t.Company||scope==null)return true;object c;if(!row.TryGetValue("company_id",out c)||c==null)return true;return scope.Contains(Convert.ToString(c));}
 Dictionary<string,object> KeyOf(Tbl t,string table,object key){
  var k=D(key);if(k==null){if(t.Pk.Count!=1)throw new HakDbException("bad-request","Thiếu khóa chính của "+table);k=new Dictionary<string,object>{{t.Pk[0],key}};}
  if(k.Count!=t.Pk.Count||!t.Pk.All(c=>k.ContainsKey(c)&&k[c]!=null))throw new HakDbException("bad-request","Thiếu khóa chính của "+table+" ("+String.Join(", ",t.Pk)+")");
  foreach(var kvp in k){var ks=kvp.Value as string;if(ks!=null&&ks.IndexOf('\0')>=0)throw new HakDbException("bad-request","Khóa chứa ký tự NUL không hợp lệ ("+table+")");}
  return k;}
 static long RevNum(object v){try{if(v is string||v is bool||v is System.Collections.IEnumerable&&!(v is string)||v is Dictionary<string,object>)throw new FormatException();var d=Convert.ToDecimal(v);if(d!=Math.Floor(d))throw new FormatException();return (long)d;}catch(Exception){throw new HakDbException("bad-request","ifRev phải là số nguyên.");}}
 string KeySql(Tbl t){return String.Join(" AND ",t.Pk.Select(c=>c+"=?"));}
 List<object> KeyArgs(Tbl t,Dictionary<string,object> k){return t.Pk.Select(c=>k[c]).ToList();}
 long? CurRev(Tbl t,string table,Dictionary<string,object> k){var r=Rows("SELECT "+(t.Rev?"rev":"1 AS rev")+" FROM "+table+" WHERE "+KeySql(t),KeyArgs(t,k));return r.Count>0?(long?)Convert.ToInt64(r[0]["rev"]):null;}
 /* Dò khóa/phiên bản (del có ifRev, guard) của phiên có phạm vi: dòng ngoài phạm vi trả 403 như các thao tác khác, không lộ số phiên bản bằng 409. */
 void ScopeProbe(Tbl t,string table,Dictionary<string,object> k,List<string> scope){
  if(scope==null)return;
  var wsql=KeySql(t);var wargs=KeyArgs(t,k);
  if(t.Company){var a=new List<object>(wargs);a.AddRange(scope.Cast<object>());var bad=Rows("SELECT COUNT(*) AS n FROM "+table+" WHERE ("+wsql+") AND company_id IS NOT NULL AND company_id NOT IN ("+(scope.Count>0?String.Join(",",scope.Select(x=>"?")):"''")+")",a);if(Convert.ToInt64(bad[0]["n"])>0)throw new HakDbException("scope","Có bản ghi ngoài phạm vi công ty được phép").With("table",table);}
  if(IsArchiveChild(table))ChildScope(table,wsql,wargs,scope);
  if(!OwnEnforced())return;
  if(IsChainTable(table)){foreach(var cid in Rows("SELECT DISTINCT "+ChainIdCol(table)+" AS i FROM "+table+" WHERE "+wsql,wargs).Select(x=>x["i"]==null?null:Convert.ToString(x["i"])))if(!ChainWritable(ChainKind(table),cid,scope))throw new HakDbException("scope","Có bản ghi ngoài phạm vi công ty được phép").With("table",table);}
  if(IsOwnedLegacy(table)){var ent=OwnEntity(table);foreach(var id in OwnTargets(t,table,wsql,wargs)){var own=table=="batch_files"?OwnersOf("batches",id):OwnersOf(ent,id);if(!OwnedBy(own,scope))throw new HakDbException("scope","Có bản ghi ngoài phạm vi công ty được phép").With("table",table);}}
 }
 /* ifRev: ABSENT = không kiểm; null = phải chưa có; số = phải đúng phiên bản */
 Dictionary<string,object> OneOp(Dictionary<string,object> op,List<string> scope){
  if(!op.ContainsKey("table")||!op.ContainsKey("op"))throw new HakDbException("bad-request","Thao tác thiếu table/op.");var table=(string)op["table"];var t=Tb(table);var kind=(string)op["op"];
  if(scope!=null&&IsOwnerUnknownUnused(table))throw new HakDbException("scope","Bảng chưa xác minh chủ sở hữu theo công ty: từ chối mặc định ("+table+")").With("table",table);
  bool hasIf=op.ContainsKey("ifRev");object ifRev=hasIf?op["ifRev"]:null;
  if(kind=="put"){
   var row=D(op.ContainsKey("row")?op["row"]:null)??new Dictionary<string,object>();foreach(var c in row.Keys)ChkCol(t,c,table);
   if(table=="kv"){object nulv;var nuls=row.TryGetValue("val",out nulv)?nulv as string:null;if(nuls!=null&&nuls.IndexOf('\0')>=0)throw new HakDbException("bad-request","Giá trị kv chứa ký tự NUL không hợp lệ.");}
   foreach(var pk in t.Pk)if(!row.ContainsKey(pk)||row[pk]==null)throw new HakDbException("bad-request","Thiếu khóa chính "+pk+" của "+table);
   if(!InScope(t,row,scope))throw new HakDbException("scope","Ngoài phạm vi công ty được phép ("+table+")").With("table",table);
   var k=KeyOf(t,table,t.Pk.ToDictionary(c=>c,c=>row[c]));var cur=CurRev(t,table,k);
   bool ownOn=scope!=null&&IsOwnedLegacy(table)&&OwnEnforced();
   string catVal=null;
   if(table=="kv"&&String.Equals(Convert.ToString(row["key"]),CatalogKey,StringComparison.Ordinal)&&row.ContainsKey("val")&&OwnEnforced()){
    if(!(row["val"] is string)){if(scope!=null)throw new HakDbException("scope","Khối Danh mục phải là chuỗi JSON").With("table","kv");}
    else{if(scope!=null)row["val"]=CatalogGuardWrite((string)row["val"],scope);catVal=(string)row["val"];}
   }
   if(scope!=null&&IsChainTable(table)&&OwnEnforced()){
    var cid=Convert.ToString(row.ContainsKey(ChainIdCol(table))?row[ChainIdCol(table)]:null);
    if(!ChainWritable(ChainKind(table),String.IsNullOrEmpty(cid)?null:cid,scope))throw new HakDbException("scope","Bản ghi thuộc công ty ngoài phạm vi").With("table",table);
    if(cur!=null&&table!="contracts"&&table!="customs_decls"){ /* hàng con đã có: cha đang lưu cũng phải trong phạm vi (không chuyển/ghi đè hàng của công ty khác) */
     var sp=Rows("SELECT "+ChainIdCol(table)+" AS i FROM "+table+" WHERE "+KeySql(t),KeyArgs(t,k));
     if(sp.Count>0&&!ChainWritable(ChainKind(table),sp[0]["i"]==null?null:Convert.ToString(sp[0]["i"]),scope))throw new HakDbException("scope","Bản ghi thuộc công ty ngoài phạm vi").With("table",table);
    }
    if(table=="customs_decls"){ /* tờ khai phải gắn hợp đồng trong phạm vi (mới hoặc đang lưu) */
     object pcv;var pc=row.TryGetValue("contract_id",out pcv)&&pcv!=null?Convert.ToString(pcv):null;
     if(pc!=null&&!ChainWritable("contracts",pc,scope))throw new HakDbException("scope","Hợp đồng của tờ khai thuộc công ty ngoài phạm vi").With("table",table);
     if(cur!=null){var sc=Rows("SELECT contract_id AS i FROM customs_decls WHERE "+KeySql(t),KeyArgs(t,k));if(sc.Count>0&&sc[0]["i"]!=null&&!ChainWritable("contracts",Convert.ToString(sc[0]["i"]),scope))throw new HakDbException("scope","Hợp đồng của tờ khai thuộc công ty ngoài phạm vi").With("table",table);}
    }
   }
   if(ownOn){Dictionary<string,object> ownDone;if(OwnGuardPut(t,table,row,k,cur,scope,out ownDone))return ownDone;}
   if(t.Company&&cur!=null&&scope!=null){var old=Rows("SELECT company_id FROM "+table+" WHERE "+KeySql(t),KeyArgs(t,k));if(old.Count>0&&old[0]["company_id"]!=null&&!scope.Contains(Convert.ToString(old[0]["company_id"])))throw new HakDbException("scope","Bản ghi thuộc công ty ngoài phạm vi").With("table",table);}
   if(scope!=null&&IsArchiveChild(table)){
    ChildScope(table,KeySql(t),KeyArgs(t,k),scope);
    var par=Rows("SELECT company_id FROM archive_records WHERE id=?",new List<object>{row["record_id"]});
    if(par.Count>0&&par[0]["company_id"]!=null&&!scope.Contains(Convert.ToString(par[0]["company_id"])))throw new HakDbException("scope","Hồ sơ cha thuộc công ty ngoài phạm vi").With("table",table);
   }
   if(hasIf&&t.Rev){
    if(ifRev==null&&cur!=null)throw new HakDbException("conflict","Bản ghi đã tồn tại ("+table+")").With("table",table).With("key",row[t.Pk[0]]).With("expected",null).With("actual",cur);
    if(ifRev!=null&&(cur==null||cur.Value!=RevNum(ifRev)))throw new HakDbException("conflict","Bản ghi đã đổi bởi nơi khác ("+table+")").With("table",table).With("key",row[t.Pk[0]]).With("expected",RevNum(ifRev)).With("actual",cur);
   }
   var cols=row.Keys.Where(c=>c!="rev").ToList();
   if(cur==null){var ic=new List<string>(cols);var iv=cols.Select(c=>row[c]).ToList();if(t.Rev){ic.Add("rev");iv.Add(1L);}
    Run("INSERT INTO "+table+"("+String.Join(",",ic)+") VALUES("+String.Join(",",ic.Select(x=>"?"))+")",iv);
    if(ownOn&&table!="batch_files")OwnStamp(OwnEntity(table),Convert.ToString(row["id"]),scope[0]);
    if(catVal!=null)CatalogStamp(catVal);
    return new Dictionary<string,object>{{"table",table},{"key",row[t.Pk[0]]},{"rev",t.Rev?(object)1L:null},{"created",true}};}
   var uc=cols.Where(c=>!t.Pk.Contains(c)).ToList();var sets=uc.Select(c=>c+"=?").ToList();var sv=uc.Select(c=>row[c]).ToList();if(t.Rev)sets.Add("rev=rev+1");
   if(sets.Count>0){sv.AddRange(KeyArgs(t,k));Run("UPDATE "+table+" SET "+String.Join(",",sets)+" WHERE "+KeySql(t),sv);}
   if(catVal!=null)CatalogStamp(catVal);
   return new Dictionary<string,object>{{"table",table},{"key",row[t.Pk[0]]},{"rev",t.Rev?(object)(cur.Value+1):null},{"created",false}};
  }
  if(kind=="del"){
   string wsql;List<object> wargs;
   if(op.ContainsKey("key")){var k=KeyOf(t,table,op["key"]);wsql=KeySql(t);wargs=KeyArgs(t,k);
    if(hasIf&&t.Rev){if(scope!=null)ScopeProbe(t,table,k,scope);var cur=CurRev(t,table,k);if(ifRev==null?cur!=null:(cur==null||cur.Value!=RevNum(ifRev)))throw new HakDbException("conflict","Bản ghi đã đổi bởi nơi khác ("+table+")").With("table",table).With("actual",cur);}}
   else{var w=Where(t,table,D(op.ContainsKey("where")?op["where"]:null)??new Dictionary<string,object>());if(w.Item1.Length==0)throw new HakDbException("bad-request","Xóa theo điều kiện cần where không rỗng");wsql=w.Item1;wargs=w.Item2;}
   bool catTouch=false;
   if(table=="kv"&&OwnEnforced()){
    if(scope!=null&&!op.ContainsKey("key")){var wd2=D(op.ContainsKey("where")?op["where"]:null);if(wd2!=null&&wd2.ContainsKey("val"))throw new HakDbException("scope","Không được xóa kv theo nội dung val với phiên có phạm vi").With("table",table);}
    var wa=new List<object>(wargs);wa.Add(CatalogKey);catTouch=Rows("SELECT 1 AS x FROM kv WHERE ("+wsql+") AND key=?",wa).Count>0;
   }
   if(scope!=null&&catTouch)CatalogGuardDelete(scope);
   if(scope!=null&&IsChainTable(table)&&OwnEnforced()){
    foreach(var cid in Rows("SELECT DISTINCT "+ChainIdCol(table)+" AS i FROM "+table+" WHERE "+wsql,wargs).Select(x=>x["i"]==null?null:Convert.ToString(x["i"])))
     if(!ChainWritable(ChainKind(table),cid,scope))throw new HakDbException("scope","Có bản ghi ngoài phạm vi công ty được phép").With("table",table);
   }
   if(scope!=null&&IsOwnedLegacy(table)&&OwnEnforced()){
    var targets=OwnTargets(t,table,wsql,wargs);var ent=OwnEntity(table);
    foreach(var id in targets){
     var own=OwnersOf(ent,id);
     if(!OwnedBy(own,scope)&&table!="batch_files")throw new HakDbException("scope","Có bản ghi ngoài phạm vi công ty được phép").With("table",table);
     if(table=="batch_files"&&!OwnedBy(OwnersOf("batches",id),scope))throw new HakDbException("scope","Có bản ghi ngoài phạm vi công ty được phép").With("table",table);
    }
    if(table=="attachments"){ // tệp đồng sở hữu: chỉ gỡ quyền của công ty này nếu còn công ty khác
     int removed=0;foreach(var id in targets){var own=OwnersOf("attachments",id);var others=own.Where(o=>!scope.Contains(o)).ToList();
      if(others.Count>0){foreach(var c in own.Where(o=>scope.Contains(o)))Run("DELETE FROM meta WHERE key=?",new List<object>{OwnKey("attachments",id,c)});removed++;}
      else{Run("DELETE FROM attachments WHERE id=?",new List<object>{id});OwnDropAll("attachments",id);removed++;}}
     return new Dictionary<string,object>{{"table",table},{"deleted",(long)removed}};
    }
    var dres=Run("DELETE FROM "+table+" WHERE "+wsql,wargs);
    if(table=="batches")foreach(var id in targets)OwnDropAll("batches",id);
    return new Dictionary<string,object>{{"table",table},{"deleted",dres}};
   }
   if(t.Company&&scope!=null){var a=new List<object>(wargs);a.AddRange(scope.Cast<object>());var bad=Rows("SELECT COUNT(*) AS n FROM "+table+" WHERE ("+wsql+") AND company_id IS NOT NULL AND company_id NOT IN ("+(scope.Count>0?String.Join(",",scope.Select(x=>"?")):"''")+")",a);if(Convert.ToInt64(bad[0]["n"])>0)throw new HakDbException("scope","Có bản ghi ngoài phạm vi công ty được phép").With("table",table);}
   if(scope!=null&&IsArchiveChild(table))ChildScope(table,wsql,wargs,scope);
   var delN=Run("DELETE FROM "+table+" WHERE "+wsql,wargs);
   if(catTouch)CatalogStamp(null);
   return new Dictionary<string,object>{{"table",table},{"deleted",delN}};
  }
  if(kind=="append"){
   if(table!="audit_log")throw new HakDbException("bad-request","append chỉ dùng cho audit_log");
   var arow=D(op.ContainsKey("row")?op["row"]:null)??new Dictionary<string,object>();foreach(var c in arow.Keys)ChkCol(t,c,table);
   if(arow.ContainsKey("seq"))throw new HakDbException("bad-request","Không được tự đặt seq của nhật ký");
   if(!InScope(t,arow,scope))throw new HakDbException("scope","Ngoài phạm vi công ty được phép ("+table+")").With("table",table);
   var acols=arow.Keys.ToList();Run("INSERT INTO "+table+"("+String.Join(",",acols)+") VALUES("+String.Join(",",acols.Select(x=>"?"))+")",acols.Select(x=>arow[x]).ToList());
   var seqRows=Rows("SELECT last_insert_rowid() AS s",new List<object>());
   return new Dictionary<string,object>{{"table",table},{"seq",Convert.ToInt64(seqRows[0]["s"])}};
  }
  if(kind=="clear"){
   if(!(op.ContainsKey("confirm")&&op["confirm"] is bool&&(bool)op["confirm"]))throw new HakDbException("bad-request","Xóa toàn bảng cần confirm:true");
   if(table=="audit_log"||table=="quarantine")throw new HakDbException("bad-request","Bảng "+table+" không được xóa toàn bộ");
   if((t.Company||IsArchiveChild(table))&&scope!=null)throw new HakDbException("scope","Tài khoản giới hạn công ty không được xóa toàn bảng "+table);
   if(table=="kv"&&OwnEnforced()){
    if(scope!=null)throw new HakDbException("scope","Phiên có phạm vi công ty không được xóa toàn bộ kv").With("table",table);
    var kvn=Run("DELETE FROM kv",new List<object>());CatalogStamp(null);
    return new Dictionary<string,object>{{"table",table},{"deleted",kvn}};
   }
   if(scope!=null&&IsChainTable(table)&&OwnEnforced()){
    foreach(var cid in Rows("SELECT DISTINCT "+ChainIdCol(table)+" AS i FROM "+table,new List<object>()).Select(x=>x["i"]==null?null:Convert.ToString(x["i"])))
     if(!ChainWritable(ChainKind(table),cid,scope))throw new HakDbException("scope","Có bản ghi ngoài phạm vi công ty được phép").With("table",table);
   }
   if(scope!=null&&IsOwnedLegacy(table)&&OwnEnforced()){
    var all=Rows("SELECT "+(table=="batch_files"?"batch_id":"id")+" AS i FROM "+table,new List<object>()).Select(x=>Convert.ToString(x["i"])).ToList();
    foreach(var id in all){var own=OwnersOf(OwnEntity(table),id);if(own.Any(o=>!scope.Contains(o))||own.Count==0)throw new HakDbException("scope","Có bản ghi ngoài phạm vi công ty được phép").With("table",table);}
    var dn=Run("DELETE FROM "+table,new List<object>());
    if(table!="batch_files")foreach(var id in all)OwnDropAll(OwnEntity(table),id);
    return new Dictionary<string,object>{{"table",table},{"deleted",dn}};
   }
   return new Dictionary<string,object>{{"table",table},{"deleted",Run("DELETE FROM "+table,new List<object>())}};
  }
  if(kind=="guard"){if(!op.ContainsKey("key"))throw new HakDbException("bad-request","guard cần key.");var k=KeyOf(t,table,op["key"]);bool hid=false;if(scope!=null){try{ScopeProbe(t,table,k,scope);}catch(HakDbException ex){if(ex.Code!="scope")throw;hid=true;}} /* dòng ngoài phạm vi coi như không tồn tại: guard không là oracle */
   var cur=hid?null:CurRev(t,table,k);
   if(ifRev==null?cur!=null:(cur==null||cur.Value!=RevNum(ifRev)))throw new HakDbException("conflict","Bản ghi đã đổi bởi nơi khác ("+table+")").With("table",table).With("key",op["key"]).With("expected",ifRev).With("actual",cur);
   return new Dictionary<string,object>{{"table",table},{"rev",cur}};}
  throw new HakDbException("bad-request","Thao tác không hỗ trợ: "+kind);
 }
 // Strict mutation path: only explicit owner mappings, within the same SQLite transaction.
 // Audit append, broad delete and clear are deliberately unavailable until trusted actor
 // and lifecycle policies exist. Legacy Tx remains available to existing routes only.
 internal List<Dictionary<string,object>> TxOwned(object opsObj,string active){
  if(String.IsNullOrWhiteSpace(active)||active!=active.Trim())throw new HakDbException("scope","Missing trusted active owner.");
  return TxCore(opsObj,new List<string>{active},active);
 }
 void AssertOwnedOp(Dictionary<string,object> op,string active){
  if(op==null||!op.ContainsKey("table")||!op.ContainsKey("op"))throw new HakDbException("bad-request","Invalid operation.");
  var table=(string)op["table"];var kind=(string)op["op"];var t=Tb(table);
  bool direct=table=="customers"||table=="archive_records"||table=="issued";
  bool child=table=="archive_data"||table=="archive_tickets";
  bool chain=IsContractChain(table);
  if(!direct&&!child&&!chain)throw new HakDbException("scope","Table has no approved mutation owner mapping.");
  if(kind!="put"&&kind!="del"&&kind!="guard")throw new HakDbException("scope","Operation not allowed on owned data.");
  Dictionary<string,object> row=null,k;
  if(kind=="put"){
   row=D(op.ContainsKey("row")?op["row"]:null);if(row==null)throw new HakDbException("bad-request","Missing row.");
   k=KeyOf(t,table,t.Pk.Where(pk=>row.ContainsKey(pk)).ToDictionary(pk=>pk,pk=>row[pk]));
  }else{
   if(!op.ContainsKey("key"))throw new HakDbException("scope","Owned operation requires an explicit key.");
   k=KeyOf(t,table,op["key"]);
  }
  var args=KeyArgs(t,k);
  if(chain){
   var cur=ContractRowOwner(t,table,k);
   var exists=Rows("SELECT 1 AS x FROM "+table+" WHERE "+KeySql(t),args).Count>0;
   if(exists&&!String.Equals(cur,active,StringComparison.Ordinal))throw new HakDbException("scope","Existing row has a different or unknown owner.");
   if(kind=="put"){var nw=ContractLinkOwner(table,row);if(!String.Equals(nw,active,StringComparison.Ordinal))throw new HakDbException("scope","New owner is unknown or differs from the active company.");}
  }else if(direct){
   var existing=Rows("SELECT company_id FROM "+table+" WHERE "+KeySql(t),args);
   if(existing.Count>0&&!String.Equals(existing[0]["company_id"] as string,active,StringComparison.Ordinal))
    throw new HakDbException("scope","Existing row has a different or unknown owner.");
   if(kind=="put"){
    object owner;if(!row.TryGetValue("company_id",out owner)||!String.Equals(owner as string,active,StringComparison.Ordinal))
     throw new HakDbException("scope","New owner must match the active company.");
   }
  }else{
   object parent;if(!k.TryGetValue("record_id",out parent)||!(parent is string))throw new HakDbException("scope","Missing parent identity.");
   var owners=Rows("SELECT company_id FROM archive_records WHERE id=?",new List<object>{parent});
   if(owners.Count!=1||!String.Equals(owners[0]["company_id"] as string,active,StringComparison.Ordinal))
    throw new HakDbException("scope","Parent owner is outside the active company.");
  }
 }
 public List<Dictionary<string,object>> Tx(object opsObj,List<string> scope){return TxCore(opsObj,scope,null);}
 List<Dictionary<string,object>> TxCore(object opsObj,List<string> scope,string active){
  var ops=A(opsObj);if(ops==null||ops.Length==0)throw new HakDbException("bad-request","ops phải là mảng không rỗng");
  if(scope!=null&&OwnEnforced()&&scope.Any(c=>!ValidOwnerId(c)))throw new HakDbException("scope","Mã công ty trong phạm vi không hợp lệ");
  if(scope!=null&&ops.Any(o=>{var od=D(o);if(od==null||!od.ContainsKey("table"))return false;var tn=Convert.ToString(od["table"]);return IsOwnedLegacy(tn)||IsChainTable(tn)||tn=="kv";}))OwnEnsure();if(ops.Length>20000)throw new HakDbException("bad-request","Quá nhiều thao tác trong một giao dịch");
  lock(gate){
   Exec("BEGIN IMMEDIATE");var res=new List<Dictionary<string,object>>();
   try{for(int i=0;i<ops.Length;i++){try{if(active!=null)AssertOwnedOp(D(ops[i]),active);res.Add(OneOp(D(ops[i]),scope));}catch(HakDbException e){e.With("opIndex",i);throw;}}Exec("COMMIT");return res;}
   catch{try{Exec("ROLLBACK");}catch{}throw;}
  }
 }
 Tuple<string,List<object>> Where(Tbl t,string table,Dictionary<string,object> where){
  var parts=new List<string>();var args=new List<object>();
  foreach(var kv in where){ChkCol(t,kv.Key,table);var cond=kv.Value;var cd=D(cond);
   if(cond!=null&&cd!=null&&!cd.ContainsKey("$b64")){
    foreach(var o in cd){
     if(o.Key=="in"){var arr=A(o.Value);if(arr==null||arr.Length==0)throw new HakDbException("bad-request","in cần mảng không rỗng");parts.Add(kv.Key+" IN ("+String.Join(",",arr.Select(x=>"?"))+")");args.AddRange(arr);}
     else{string sym;switch(o.Key){case "gt":sym=">";break;case "gte":sym=">=";break;case "lt":sym="<";break;case "lte":sym="<=";break;case "ne":sym="<>";break;default:throw new HakDbException("bad-request","Toán tử không hỗ trợ: "+o.Key);}parts.Add(kv.Key+sym+"?");args.Add(o.Value);}
    }
   }else if(cond==null)parts.Add(kv.Key+" IS NULL");else{parts.Add(kv.Key+"=?");args.Add(cond);}
  }
  return Tuple.Create(String.Join(" AND ",parts),args);
 }
 // Strict read path for a future trusted native session. Legacy Query remains unchanged
 // until enrollment and endpoint authorization are wired. Unknown ownership is denied.
 internal Dictionary<string,object> QueryOwned(Dictionary<string,object> q,List<string> authorized){
  if(authorized==null||authorized.Count==0||authorized.Any(x=>String.IsNullOrWhiteSpace(x)||x!=x.Trim()))
   throw new HakDbException("scope","Missing trusted owner scope.");
  return QueryCore(q,new List<string>(authorized),true);
 }
 public Dictionary<string,object> Query(Dictionary<string,object> q,List<string> scope,string[] hiddenKvPrefixes=null){return QueryCore(q,scope,false,hiddenKvPrefixes);}
 Dictionary<string,object> QueryCore(Dictionary<string,object> q,List<string> scope,bool strict,string[] hiddenKvPrefixes=null){
  var table=(string)q["table"];var t=Tb(table);
  if(scope!=null&&OwnEnforced()&&scope.Any(c=>!ValidOwnerId(c)))throw new HakDbException("scope","Mã công ty trong phạm vi không hợp lệ");
  if(scope!=null&&(IsOwnedLegacy(table)||IsChainTable(table)||table=="kv"))OwnEnsure();
  if(scope!=null&&IsOwnerUnknownUnused(table))throw new HakDbException("scope","Bảng chưa xác minh chủ sở hữu theo công ty: từ chối mặc định ("+table+")").With("table",table);
  if(q.ContainsKey("cols")&&q["cols"]!=null&&(A(q["cols"])==null||A(q["cols"]).Any(x=>!(x is string))))throw new HakDbException("bad-request","cols phải là mảng chuỗi.");
  if(q.ContainsKey("order")&&q["order"]!=null&&(A(q["order"])==null||A(q["order"]).Any(x=>A(x)==null||A(x).Length==0)))throw new HakDbException("bad-request","order phải là mảng các cặp [cột, hướng].");
  if(q.ContainsKey("limit")&&q["limit"]!=null){decimal lm;if(q["limit"] is string||q["limit"] is bool||!Decimal.TryParse(Convert.ToString(q["limit"],System.Globalization.CultureInfo.InvariantCulture),System.Globalization.NumberStyles.Float,System.Globalization.CultureInfo.InvariantCulture,out lm)||lm<0||lm!=Math.Floor(lm))throw new HakDbException("bad-request","limit phải là số nguyên không âm.");}
  List<string> wanted;if(q.ContainsKey("cols")&&q["cols"]!=null)wanted=A(q["cols"]).Select(x=>(string)x).ToList();else wanted=t.Cols.Where(c=>!t.Blobs.Contains(c)).ToList();
  foreach(var c in wanted)ChkCol(t,c,table);
  if(scope!=null&&table=="kv"&&OwnEnforced()){ /* chống dò nội dung Danh mục qua điều kiện/sắp xếp trên val */
   var wd=D(q.ContainsKey("where")?q["where"]:null);if(wd!=null&&wd.ContainsKey("val"))throw new HakDbException("scope","Không được lọc theo nội dung val của kv với phiên có phạm vi").With("table",table);
   if(q.ContainsKey("order")&&q["order"]!=null)foreach(var oo2 in A(q["order"])){var pp=A(oo2);if(pp!=null&&pp.Length>0&&Convert.ToString(pp[0])=="val")throw new HakDbException("scope","Không được sắp xếp theo val của kv với phiên có phạm vi").With("table",table);}
  }
  var w=Where(t,table,D(q.ContainsKey("where")?q["where"]:null)??new Dictionary<string,object>());
  var args=new List<object>(w.Item2);var conds=new List<string>();if(w.Item1.Length>0)conds.Add(w.Item1);
  if(table=="kv"&&hiddenKvPrefixes!=null)foreach(var prefix in hiddenKvPrefixes){
   conds.Add("substr(key,1,?)<>?");args.Add(prefix.Length);args.Add(prefix);
  }
  if(strict){
   var placeholders=String.Join(",",scope.Select(x=>"?"));
   // Only verified owner columns and their explicit structural children. Do not
   // infer ownership from exporter_id, principal_id, buyer_id or counterparty MST.
   if(table=="customers"||table=="archive_records"||table=="issued"||table=="audit_log")
    conds.Add("(company_id IS NOT NULL AND company_id IN ("+placeholders+"))");
   else if(table=="archive_data"||table=="archive_tickets")
    conds.Add("EXISTS (SELECT 1 FROM archive_records AS owner WHERE owner.id="+table+".record_id AND owner.company_id IN ("+placeholders+"))");
   else if(IsContractChain(table))
    conds.Add(ContractOwnerExpr(table)+" IN ("+placeholders+")");
   else if(IsOwnedLegacy(table)&&OwnEnforced())
    conds.Add(OwnCond(table,scope));
   else throw new HakDbException("scope","Table has no verified owner mapping.");
   args.AddRange(scope.Cast<object>());
  }else if(scope!=null&&IsArchiveChild(table)){conds.Add("EXISTS (SELECT 1 FROM archive_records AS owner WHERE owner.id="+table+".record_id AND (owner.company_id IS NULL OR owner.company_id IN ("+(scope.Count>0?String.Join(",",scope.Select(x=>"?")):"''")+")))");args.AddRange(scope.Cast<object>());
  }else if(scope!=null&&IsOwnedLegacy(table)&&OwnEnforced()){conds.Add(OwnCond(table,scope));args.AddRange(scope.Cast<object>());
  }else if(scope!=null&&IsChainTable(table)&&OwnEnforced()){conds.Add(ChainCond(table,scope));args.AddRange(scope.Cast<object>());
  }else if(t.Company&&scope!=null){conds.Add("(company_id IS NULL OR company_id IN ("+(scope.Count>0?String.Join(",",scope.Select(x=>"?")):"''")+"))");args.AddRange(scope.Cast<object>());}
  var from=" FROM "+table+(conds.Count>0?" WHERE "+String.Join(" AND ",conds):"");
  var outD=new Dictionary<string,object>();
  lock(gate){
   if(q.ContainsKey("count")&&q["count"] is bool&&(bool)q["count"])outD["total"]=Convert.ToInt64(Rows("SELECT COUNT(*) AS n"+from,args)[0]["n"]);
   var sel="SELECT "+String.Join(",",wanted)+from;
   if(q.ContainsKey("order")&&q["order"]!=null)sel+=" ORDER BY "+String.Join(",",A(q["order"]).Select(o=>{var p=A(o);var c=(string)p[0];ChkCol(t,c,table);return c+(p.Length>1&&String.Equals(Convert.ToString(p[1]),"desc",StringComparison.OrdinalIgnoreCase)?" DESC":" ASC");}));
   long lim=q.ContainsKey("limit")&&q["limit"]!=null?Math.Min(Convert.ToInt64(q["limit"]),200000):50000;sel+=" LIMIT "+lim;
   if(q.ContainsKey("offset")&&q["offset"]!=null&&Convert.ToInt64(q["offset"])>0)sel+=" OFFSET "+Convert.ToInt64(q["offset"]);
   var resRows=Rows(sel,args);
   if(!strict&&scope!=null&&table=="kv"&&OwnEnforced())foreach(var rr in resRows){object kk,vv;if(rr.TryGetValue("key",out kk)&&String.Equals(Convert.ToString(kk),CatalogKey,StringComparison.Ordinal)&&rr.TryGetValue("val",out vv)&&vv is string)rr["val"]=CatalogFilterForRead((string)vv,scope);}
   outD["rows"]=resRows;
  }
  return outD;
 }
 public Dictionary<string,object> Counts(){lock(gate){var o=new Dictionary<string,object>();foreach(var n in tables.Keys)o[n]=Convert.ToInt64(Rows("SELECT COUNT(*) AS n FROM "+n,new List<object>())[0]["n"]);return o;}}
 public Dictionary<string,object> Check(){lock(gate){
  var ic=Rows("PRAGMA integrity_check",new List<object>()).Select(r=>Convert.ToString(r.Values.First())).ToList();var fk=Rows("PRAGMA foreign_key_check",new List<object>());
  return new Dictionary<string,object>{{"ok",ic.Count==1&&ic[0]=="ok"&&fk.Count==0},{"integrity",ic},{"foreignKeys",fk},{"schema",SchemaVersion()}};}}
 // Read-only preflight for a standalone snapshot; never runs migration or creates
 // identity metadata. A WAL/journal-bearing input needs a separate recovery path.
 // Pure manifest validation, shared-store B1: owner set is supplied by the
 // authenticated registry, not inferred from archive rows or counterparties.
 internal sealed class BackupIdentity {
  public string productId {get;set;}
  public string databaseId {get;set;}
  public Dictionary<string,string> owners {get;set;}
 }
 internal sealed class BackupFileV2 {
  public string name {get;set;}
  public long size {get;set;}
  public string sha256 {get;set;}
 }
 internal sealed class BackupManifestV2 {
  public int backupFormatVersion {get;set;}
  public string backupType {get;set;}
  public BackupIdentity identity {get;set;}
  public int schemaVersion {get;set;}
  public string createdAt {get;set;}
  public string appVersion {get;set;}
  public string scope {get;set;}
  public string source {get;set;}
  public BackupFileV2[] files {get;set;}
  public string file {get;set;}
  public long size {get;set;}
  public string sha256 {get;set;}
 }
 static bool ValidBackupIdentity(BackupIdentity i){
  Guid id;
  if(i==null||i.productId!="com.hakgroup.xuathang"||!Guid.TryParseExact(i.databaseId,"D",out id)||i.owners==null||i.owners.Count<1||i.owners.Count>10000)return false;
  var taxes=new HashSet<string>(StringComparer.Ordinal);
  foreach(var p in i.owners)
   if(String.IsNullOrWhiteSpace(p.Key)||p.Key!=p.Key.Trim()||p.Key.Length>128||p.Value==null||
      !System.Text.RegularExpressions.Regex.IsMatch(p.Value,@"^[0-9]{10}(-[0-9]{3})?\z")||!taxes.Add(p.Value))return false;
  return true;
 }
 static string BackupAppVersion(){
  using(var stream=typeof(HakDb).Assembly.GetManifestResourceStream("hak.app-version.js")){
   if(stream==null)throw new HakDbException("io","Missing embedded app version.");
   using(var rd=new StreamReader(stream,Encoding.UTF8)){
    var match=System.Text.RegularExpressions.Regex.Match(rd.ReadToEnd(),@"HAK[.]VERSION\s*=\s*'([0-9]+[.][0-9]+[.][0-9]+)'");
    if(!match.Success)throw new HakDbException("io","Invalid embedded app version.");
    return match.Groups[1].Value;
   }
  }
 }
 internal static BackupManifestV2 BuildManifestV2(string snapshot,BackupIdentity trusted){
  if(!ValidBackupIdentity(trusted))throw new HakDbException("scope","Missing verified backup owner binding.");
  InspectSnapshot(snapshot,trusted.databaseId);
  using(var s=System.IO.File.OpenRead(snapshot))using(var hash=SHA256.Create()){
   var file=new BackupFileV2{name=Path.GetFileName(snapshot),size=s.Length,sha256=BitConverter.ToString(hash.ComputeHash(s)).Replace("-","").ToLowerInvariant()};
   return new BackupManifestV2{backupFormatVersion=2,backupType="shared-sqlite",identity=new BackupIdentity{
    productId=trusted.productId,databaseId=trusted.databaseId,owners=new Dictionary<string,string>(trusted.owners,StringComparer.Ordinal)},
    schemaVersion=Latest,createdAt=DateTime.UtcNow.ToString("o"),appVersion=BackupAppVersion(),
    scope="whole-database",source="sqlite-snapshot",files=new[]{file},file=file.name,size=file.size,sha256=file.sha256};
  }
 }
 // This is a preflight, not authorization to restore. A caller must independently
 // authenticate admin and validate source provenance against a trusted registry.
 internal static bool ValidateManifestV2(string snapshot,BackupManifestV2 m,BackupIdentity target){
  DateTimeOffset created;
  if(m==null||m.backupFormatVersion!=2||m.backupType!="shared-sqlite"||m.schemaVersion!=Latest||
     !ValidBackupIdentity(m.identity)||!ValidBackupIdentity(target)||m.identity.productId!=target.productId||
     m.identity.owners.Count!=target.owners.Count||m.identity.owners.Any(p=>!target.owners.ContainsKey(p.Key)||target.owners[p.Key]!=p.Value)||
     m.scope!="whole-database"||m.source!="sqlite-snapshot"||
     m.appVersion==null||!System.Text.RegularExpressions.Regex.IsMatch(m.appVersion,@"^[0-9]+[.][0-9]+[.][0-9]+\z")||
     m.files==null||m.files.Length!=1||m.files[0]==null||m.files[0].name!=m.file||m.files[0].sha256!=m.sha256||m.files[0].size!=m.size||
     m.file!=Path.GetFileName(snapshot)||m.size<=0||m.sha256==null||!System.Text.RegularExpressions.Regex.IsMatch(m.sha256,@"^[0-9a-f]{64}\z")||
     !DateTimeOffset.TryParseExact(m.createdAt,"o",System.Globalization.CultureInfo.InvariantCulture,System.Globalization.DateTimeStyles.None,out created))
   throw new HakDbException("scope","Backup manifest or owner binding mismatch.");
  using(var s=System.IO.File.OpenRead(snapshot))using(var hash=SHA256.Create()){
   if(s.Length!=m.size||BitConverter.ToString(hash.ComputeHash(s)).Replace("-","").ToLowerInvariant()!=m.sha256)
    throw new HakDbException("io","Backup hash or size mismatch.");
  }
  InspectSnapshot(snapshot,m.identity.databaseId);
  // False means a separate authenticated, explicit replacement approval is required.
  return String.Equals(m.identity.databaseId,target.databaseId,StringComparison.Ordinal);
 }
 internal static string InspectSnapshot(string file,string expectedId,bool immutable=false){
  Guid parsed;
  if(!Guid.TryParseExact(expectedId,"D",out parsed))throw new HakDbException("io","Invalid expected database identity.");
  if(!System.IO.File.Exists(file)||new[]{"-wal","-shm","-journal"}.Any(s=>System.IO.File.Exists(file+s)))
   throw new HakDbException("io","Missing or non-standalone database snapshot.");
  using(var h=new HakDb()){
   h.File=file;
   string filename=file;int flags=Sqlite.OPEN_READONLY;
   if(immutable){
    // The caller pins the closed file and checks for SQLite sidecars before
    // using immutable mode. A read-only preflight must not create WAL/SHM.
    var uri=new Uri(Path.GetFullPath(file));
    filename=(uri.IsUnc?"file:////"+uri.Host+uri.AbsolutePath:uri.AbsoluteUri)+"?immutable=1";
    flags|=Sqlite.OPEN_URI;
   }
   if(Sqlite.sqlite3_open_v2(Sqlite.U8(filename),out h.db,flags,IntPtr.Zero)!=Sqlite.OK)
    throw new HakDbException("io","Cannot open snapshot read-only.");
   h.Exec("PRAGMA trusted_schema=OFF");h.Exec("PRAGMA query_only=ON");
   if(h.Meta("schema_version")!=Latest.ToString()||h.Meta("database_id")!=expectedId)
    throw new HakDbException("io","Snapshot schema or database identity mismatch.");
   var integrity=h.Rows("PRAGMA integrity_check",new List<object>());
   if(integrity.Count!=1||Convert.ToString(integrity[0].Values.First())!="ok"||h.Rows("PRAGMA foreign_key_check",new List<object>()).Count!=0)
    throw new HakDbException("io","Snapshot integrity failed.");
   return expectedId;
  }
 }
 /* Bản sao nhất quán: VACUUM INTO, kiểm tra chỉ đọc, flush và công bố không ghi đè. */
 public Dictionary<string,object> Backup(string dest){
  if(System.IO.File.Exists(dest))throw new HakDbException("bad-request","Tệp đích đã tồn tại: "+dest);
  Directory.CreateDirectory(Path.GetDirectoryName(dest));
  // A private staging directory avoids deleting another operation's .part.
  var stage=Path.Combine(Path.GetDirectoryName(dest),".hak-backup-"+Guid.NewGuid().ToString("N"));
  Directory.CreateDirectory(stage);var tmp=Path.Combine(stage,"snapshot.db");
  lock(gate){try{
   string id=Meta("database_id");
   Run("VACUUM INTO ?",new List<object>{tmp});
   InspectSnapshot(tmp,id);
   string sha;long size;
   using(var s=new FileStream(tmp,FileMode.Open,FileAccess.ReadWrite,FileShare.None)){
    s.Flush(true);size=s.Length;using(var h=SHA256.Create())sha=BitConverter.ToString(h.ComputeHash(s)).Replace("-","").ToLowerInvariant();
   }
   System.IO.File.Move(tmp,dest);
   return new Dictionary<string,object>{{"path",dest},{"sha256",sha},{"size",size},{"schema",SchemaVersion()},{"databaseId",id}};
  }catch(HakDbException){throw;}
   catch(Exception e){throw new HakDbException("io","Sao lưu thất bại: "+e.Message);}
   finally{try{Directory.Delete(stage,true);}catch{}}
  }
 }
 internal List<Dictionary<string,object>> SqlRows(string sql,List<object> args){lock(gate){return Rows(sql,args);}} // chỉ cho selftest nội bộ
 public void Dispose(){lock(gate){if(db!=IntPtr.Zero){Sqlite.sqlite3_close_v2(db);db=IntPtr.Zero;}}}
}

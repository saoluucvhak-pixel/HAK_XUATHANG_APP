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
 const int Port=31879,MaxBytes=26*1024*1024;static readonly JavaScriptSerializer Json=new JavaScriptSerializer{MaxJsonLength=45*1024*1024};static readonly SemaphoreSlim Busy=new SemaphoreSlim(1,1);static readonly SemaphoreSlim FileBusy=new SemaphoreSlim(1,1);
 static string NewDbSessionId(){var bytes=new byte[32];using(var rng=System.Security.Cryptography.RandomNumberGenerator.Create())rng.GetBytes(bytes);return BitConverter.ToString(bytes).Replace("-","").ToLowerInvariant();}
 static void PruneDbSessions(DateTime now){foreach(var id in DbSessions.Where(kv=>kv.Value.Exp<=now).Select(kv=>kv.Key).ToArray())DbSessions.Remove(id);}
 static HakDb dbInstance=null;static readonly object dbLock=new object();
 static string DataDir{get{var e=Environment.GetEnvironmentVariable("HAK_DATA_DIR");return String.IsNullOrWhiteSpace(e)?Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"HAK_XUATHANG","data"):e;}}
 static HakDb GetDb(){lock(dbLock){if(dbInstance!=null)return dbInstance;RecoverInterruptedSqliteRestores(DataDir);string schema;using(var rs=Assembly.GetExecutingAssembly().GetManifestResourceStream("hak.schema.v1.sql"))using(var rd=new StreamReader(rs,Encoding.UTF8))schema=rd.ReadToEnd();var dbPath=Path.Combine(DataDir,"hak.db");var binding=Path.Combine(DataDir,"hak.db.identity");string expected=File.Exists(binding)?File.ReadAllText(binding,Encoding.UTF8).Trim():null;Guid parsed;if(expected!=null&&!Guid.TryParseExact(expected,"D",out parsed))throw new HakDbException("io","Tệp định danh DB không hợp lệ; cần kiểm tra dữ liệu.");var opened=HakDb.Open(dbPath,schema,expected);try{if(expected==null){var id=opened.Meta("database_id");if(!Guid.TryParseExact(id,"D",out parsed))throw new HakDbException("io","Danh tính DB không hợp lệ.");var temp=binding+"."+Guid.NewGuid().ToString("N")+".tmp";try{File.WriteAllText(temp,id,new UTF8Encoding(false));File.Move(temp,binding);}finally{if(File.Exists(temp))File.Delete(temp);}}dbInstance=opened;}catch{opened.Dispose();throw;}/* CHỈ để CI / thử nghiệm: kích hoạt SQLite khi có HAK_DB_ACTIVATE=1 VÀ thư mục dữ liệu thử HAK_DATA_DIR; bản dùng thật không bao giờ tự kích hoạt (phải qua di trú có đối chiếu). */if(Environment.GetEnvironmentVariable("HAK_DB_ACTIVATE")=="1"&&!String.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("HAK_DATA_DIR"))&&dbInstance.Meta("active_backend")==null)dbInstance.SetMeta("active_backend","sqlite");/* Data Ownership: dữ liệu đã có từ bản cũ được xác định owner (idempotent, sao lưu trước, có journal) */if(dbInstance.Meta("active_backend")=="sqlite"&&dbInstance.Meta("own.disabled.v1")==null){try{dbInstance.OwnershipBackfill(Path.Combine(DataDir,"backups"));}catch(Exception e){Console.Error.WriteLine("ownership backfill: "+e.Message);}}return dbInstance;}}
 static Dictionary<string,object> DbErr(string code,string message,Dictionary<string,object> extra){var e=new Dictionary<string,object>{{"code",code},{"message",message}};if(extra!=null)foreach(var kv in extra)e[kv.Key]=kv.Value;return new Dictionary<string,object>{{"error",e}};}
 static string SafeBackupName(string raw){var n=System.Text.RegularExpressions.Regex.Replace(String.IsNullOrEmpty(raw)?"hak-"+DateTime.UtcNow.ToString("yyyyMMdd-HHmmss"):raw,"[^A-Za-z0-9._-]","_");n=System.Text.RegularExpressions.Regex.Replace(n,@"\.{2,}","_").TrimStart('.');if(n.Length>80)n=n.Substring(0,80);if(n.Length==0)n="backup";return n.EndsWith(".db")?n:n+".db";}
 /* Sao lưu vào THƯ MỤC NGƯỜI DÙNG CHỌN — cùng hợp đồng với tools/hakdb/server.cjs (backupToDir): dir tuyệt đối, không có "..", tên HAK_SQLite_<yyyymmdd-HHMMSS>.db, kiểm integrity_check bản vừa ghi, xoay vòng chỉ xóa tệp đúng mẫu đó. (C# 5: không dùng cú pháp mới.) */
 static readonly System.Text.RegularExpressions.Regex AutoBackupName=new System.Text.RegularExpressions.Regex(@"^HAK_SQLite_\d{8}-\d{6}\.db$");

 /* Quy tắc chủ sở hữu hợp đồng: bên xuất là khách hàng nội bộ có company_id. Không rõ/mâu thuẫn => không ai (ngoài quản trị đặc biệt) đọc/ghi được qua đường nghiêm ngặt. */
 static bool ContractChainOwnershipSelfTest(HakDb db){
  Func<string,Dictionary<string,object>,Dictionary<string,object>> put=(table,row)=>new Dictionary<string,object>{{"op","put"},{"table",table},{"row",row}};
  Func<string,object,Dictionary<string,object>> del=(table,key)=>new Dictionary<string,object>{{"op","del"},{"table",table},{"key",key}};
  var ops=new List<object>{
   put("customers",new Dictionary<string,object>{{"id","cuA"},{"company_id","A"},{"doc","{}"}}),
   put("customers",new Dictionary<string,object>{{"id","cuB"},{"company_id","B"},{"doc","{}"}}),
   put("customers",new Dictionary<string,object>{{"id","cuX"},{"company_id",null},{"doc","{}"}}),
   put("contracts",new Dictionary<string,object>{{"id","c1"},{"exporter_id","cuA"},{"doc","{}"}}),
   put("contracts",new Dictionary<string,object>{{"id","c2"},{"exporter_id","cuB"},{"doc","{}"}}),
   put("contracts",new Dictionary<string,object>{{"id","c3"},{"exporter_id","cuX"},{"doc","{}"}}),
   put("contracts",new Dictionary<string,object>{{"id","c4"},{"exporter_id",null},{"doc","{}"}}),
   put("contract_details",new Dictionary<string,object>{{"id","d1"},{"contract_id","c1"},{"doc","{}"}}),
   put("contract_details",new Dictionary<string,object>{{"id","d2"},{"contract_id","c2"},{"doc","{}"}}),
   put("contract_addenda",new Dictionary<string,object>{{"id","a1"},{"contract_id","c1"},{"doc","{}"}}),
   put("customs_decls",new Dictionary<string,object>{{"id","x1"},{"no","1"},{"contract_id","c1"},{"doc","{}"}}),
   put("customs_decls",new Dictionary<string,object>{{"id","x2"},{"no","2"},{"contract_id","c2"},{"doc","{}"}}),
   put("customs_decls",new Dictionary<string,object>{{"id","x3"},{"no","3"},{"contract_id",null},{"doc","{}"}}),
   put("customs_supplements",new Dictionary<string,object>{{"id","s1"},{"decl_id","x1"},{"doc","{}"}}),
   put("customs_supplements",new Dictionary<string,object>{{"id","s2"},{"decl_id","x2"},{"doc","{}"}}),
   put("customs_payments",new Dictionary<string,object>{{"id","p1"},{"decl_id","x1"},{"doc","{}"}}),
   put("customs_payments",new Dictionary<string,object>{{"id","p2"},{"decl_id","x2"},{"doc","{}"}})
  };
  db.Tx(ops.ToArray(),null);
  foreach(var table in new[]{"contracts","contract_details","contract_addenda","customs_decls","customs_supplements","customs_payments"}){
   var q=new Dictionary<string,object>{{"table",table},{"count",true}};
   var a=db.QueryOwned(q,new List<string>{"A"});
   if(Convert.ToInt64(a["total"])!=1)return false;
   var b=db.QueryOwned(q,new List<string>{"B"});
   if(Convert.ToInt64(b["total"])!=(table=="contract_addenda"?0:1))return false;
   if(Convert.ToInt64(db.QueryOwned(q,new List<string>{"C"})["total"])!=0)return false;
  }
  // bản ghi owner không rõ (c3 bên xuất không công ty, c4 không bên xuất, x3 mồ côi) không lộ cho bất kỳ công ty nào
  var all=db.QueryOwned(new Dictionary<string,object>{{"table","contracts"},{"count",true}},new List<string>{"A","B","C"});
  if(Convert.ToInt64(all["total"])!=2)return false;
  var allDecl=db.QueryOwned(new Dictionary<string,object>{{"table","customs_decls"},{"count",true}},new List<string>{"A","B","C"});
  if(Convert.ToInt64(allDecl["total"])!=2)return false;
  Action<object[],string> mustDeny=(o,who)=>{
   try{db.TxOwned(o,who);throw new InvalidOperationException("allowed");}
   catch(HakDbException e){if(e.Code!="scope")throw new InvalidOperationException("code "+e.Code);}
  };
  try{
   db.TxOwned(new object[]{put("contracts",new Dictionary<string,object>{{"id","c5"},{"exporter_id","cuA"},{"doc","{}"}}),put("contract_details",new Dictionary<string,object>{{"id","d5"},{"contract_id","c5"},{"doc","{}"}})},"A");
   mustDeny(new object[]{put("contracts",new Dictionary<string,object>{{"id","c6"},{"exporter_id","cuB"},{"doc","{}"}})},"A");
   mustDeny(new object[]{put("contracts",new Dictionary<string,object>{{"id","c7"},{"exporter_id","cuX"},{"doc","{}"}})},"A");
   mustDeny(new object[]{put("contracts",new Dictionary<string,object>{{"id","c8"},{"exporter_id",null},{"doc","{}"}})},"A");
   mustDeny(new object[]{put("contracts",new Dictionary<string,object>{{"id","c2"},{"exporter_id","cuA"},{"doc","{}"}})},"A");
   mustDeny(new object[]{del("contracts","c2")},"A");
   mustDeny(new object[]{del("contracts","c3")},"A");
   mustDeny(new object[]{put("contract_details",new Dictionary<string,object>{{"id","d9"},{"contract_id","c2"},{"doc","{}"}})},"A");
   mustDeny(new object[]{put("customs_payments",new Dictionary<string,object>{{"id","p9"},{"decl_id","x2"},{"doc","{}"}})},"A");
   mustDeny(new object[]{put("customs_supplements",new Dictionary<string,object>{{"id","s9"},{"decl_id","x3"},{"doc","{}"}})},"A");
   mustDeny(new object[]{del("customs_decls","x3")},"A");
  }catch(InvalidOperationException){return false;}
  return Convert.ToInt64(db.QueryOwned(new Dictionary<string,object>{{"table","contracts"},{"count",true},{"where",new Dictionary<string,object>{{"id","c5"}}}},new List<string>{"A"})["total"])==1;
 }

 /* Migration owner cho batches / batch_files / attachments trên fixture đại diện (không dùng dữ liệu production). */
 static bool F(int n){Console.Error.WriteLine("ownership-migration step "+n);return false;}
 static bool OwnershipMigrationSelfTest(){
  string dir=Path.Combine(Path.GetTempPath(),"hak-own-"+Guid.NewGuid().ToString("N"));
  Directory.CreateDirectory(dir);
  try{using(var db=HakDb.Open(Path.Combine(dir,"test.db"),SchemaSqlText())){
   Func<string,Dictionary<string,object>,Dictionary<string,object>> put=(table,row)=>new Dictionary<string,object>{{"op","put"},{"table",table},{"row",row}};
   Func<string,object,Dictionary<string,object>> del=(table,key)=>new Dictionary<string,object>{{"op","del"},{"table",table},{"key",key}};
   var seed=new List<object>{
    put("customers",new Dictionary<string,object>{{"id","cuA"},{"company_id","A"},{"doc","{}"}}),
    put("customers",new Dictionary<string,object>{{"id","cuB"},{"company_id","B"},{"doc","{}"}}),
    put("customers",new Dictionary<string,object>{{"id","cuX"},{"company_id",null},{"doc","{}"}}),
    put("contracts",new Dictionary<string,object>{{"id","c1"},{"exporter_id","cuA"},{"doc","{\"contractFiles\":[\"f1\"]}"}}),
    put("contracts",new Dictionary<string,object>{{"id","c2"},{"exporter_id","cuB"},{"doc","{\"details\":[{\"certificateFiles\":[\"f2\",\"f1\"]}]}"}}),
    put("contracts",new Dictionary<string,object>{{"id","c3"},{"exporter_id","cuX"},{"doc","{\"contractFiles\":[\"f3\"]}"}}),
    put("issued",new Dictionary<string,object>{{"id","i1"},{"company_id","A"},{"doc","{\"batch\":\"x.xlsx\",\"type\":\"T\"}"}}),
    put("issued",new Dictionary<string,object>{{"id","i2"},{"company_id","B"},{"doc","{\"batch\":\"y.xlsx\",\"type\":\"T\"}"}}),
    put("issued",new Dictionary<string,object>{{"id","i3"},{"company_id","A"},{"doc","{\"batch\":\"z.xlsx\",\"type\":\"T\"}"}}),
    put("issued",new Dictionary<string,object>{{"id","i4"},{"company_id","B"},{"doc","{\"batch\":\"z.xlsx\",\"type\":\"T\"}"}})
   };
   foreach(var f in new[]{"x","y","z","w"}){
    seed.Add(put("batches",new Dictionary<string,object>{{"id","T|"+f+".xlsx"},{"type","T"},{"filename",f+".xlsx"},{"doc","{}"}}));
    seed.Add(put("batch_files",new Dictionary<string,object>{{"batch_id","T|"+f+".xlsx"},{"bytes",new Dictionary<string,object>{{"$b64","AA=="}}},{"sha256","h"},{"size",1}}));
   }
   string sh0=BitConverter.ToString(SHA256.Create().ComputeHash(new byte[]{0})).Replace("-","").ToLowerInvariant();
   foreach(var f in new[]{"f1","f2","f3","f4"})seed.Add(put("attachments",new Dictionary<string,object>{{"id",f},{"size",1},{"sha256",sh0},{"bytes",new Dictionary<string,object>{{"$b64","AA=="}}},{"doc","{}"}}));
   db.Tx(seed.ToArray(),null);
   Func<string,string[],string[]> ids=(table,sc)=>{var r=db.Query(new Dictionary<string,object>{{"table",table},{"order",new object[]{new object[]{table=="batch_files"?"batch_id":"id","asc"}}}},new List<string>(sc));return ((List<Dictionary<string,object>>)r["rows"]).Select(x=>Convert.ToString(x[table=="batch_files"?"batch_id":"id"])).ToArray();};
   Func<string[],string> j=a=>String.Join(",",a);
   // trước migration: hành vi cũ (chưa có journal) => chưa áp dụng ràng buộc
   if(ids("batches",new[]{"A"}).Length!=4)return F(1);
   db.SetMeta("active_backend","sqlite");
   var before=db.Counts();
   var res=db.OwnershipBackfill(Path.Combine(dir,"backups"));
   if(Convert.ToInt32(res["batchesDetermined"])!=2||Convert.ToInt32(res["batchesConflict"])!=1||Convert.ToInt32(res["batchesUnknown"])!=1)return F(2);
   if(res["backup"]==null||!File.Exists((string)res["backup"]))return F(3);
   var after=db.Counts();foreach(var kv in before)if(kv.Key!="meta"&&Convert.ToInt64(after[kv.Key])!=Convert.ToInt64(kv.Value))return F(4); // không mất dữ liệu
   if(j(ids("batches",new[]{"A"}))!="T|x.xlsx"||j(ids("batches",new[]{"B"}))!="T|y.xlsx"||j(ids("batches",new[]{"A","B"}))!="T|x.xlsx,T|y.xlsx")return F(5);
   if(j(ids("batch_files",new[]{"A"}))!="T|x.xlsx"||j(ids("batch_files",new[]{"B"}))!="T|y.xlsx")return F(6);
   if(j(ids("attachments",new[]{"A"}))!="f1"||j(ids("attachments",new[]{"B"}))!="f1,f2"||ids("attachments",new[]{"C"}).Length!=0)return F(7);
   // unrestricted (chưa đăng ký công ty) vẫn thấy hết: dữ liệu chưa xác định không bị mất
   if(((List<Dictionary<string,object>>)db.Query(new Dictionary<string,object>{{"table","batches"}},null)["rows"]).Count!=4)return F(8);
   // idempotent
   var res2=db.OwnershipBackfill(Path.Combine(dir,"backups"));
   if(Convert.ToInt32(res2["written"])!=0||Convert.ToInt32(res2["batchesUnknown"])!=1)return F(9);
   Action<string,object[],string[]> mustDeny=(what,ops,sc)=>{try{db.Tx(ops,new List<string>(sc));throw new InvalidOperationException(what);}catch(HakDbException e){if(e.Code!="scope")throw new InvalidOperationException(what+":"+e.Code);}};
   try{
    db.Tx(new object[]{put("batches",new Dictionary<string,object>{{"id","T|x.xlsx"},{"type","T"},{"filename","x.xlsx"},{"doc","{\"v\":2}"}})},new List<string>{"A"});
    mustDeny("put other",new object[]{put("batches",new Dictionary<string,object>{{"id","T|y.xlsx"},{"type","T"},{"filename","y.xlsx"},{"doc","{}"}})},new[]{"A"});
    mustDeny("put unknown",new object[]{put("batches",new Dictionary<string,object>{{"id","T|w.xlsx"},{"type","T"},{"filename","w.xlsx"},{"doc","{}"}})},new[]{"A"});
    mustDeny("put conflict",new object[]{put("batches",new Dictionary<string,object>{{"id","T|z.xlsx"},{"type","T"},{"filename","z.xlsx"},{"doc","{}"}})},new[]{"A"});
    mustDeny("put file other",new object[]{put("batch_files",new Dictionary<string,object>{{"batch_id","T|y.xlsx"},{"bytes",new Dictionary<string,object>{{"$b64","AA=="}}},{"sha256","h"},{"size",1}})},new[]{"A"});
    mustDeny("del other",new object[]{del("batches","T|y.xlsx")},new[]{"A"});
    mustDeny("del unknown",new object[]{del("batches","T|w.xlsx")},new[]{"A"});
    mustDeny("clear",new object[]{new Dictionary<string,object>{{"op","clear"},{"table","batches"},{"confirm",true}}},new[]{"A"});
    mustDeny("att different content",new object[]{put("attachments",new Dictionary<string,object>{{"id","f2"},{"size",1},{"sha256","other"},{"bytes",new Dictionary<string,object>{{"$b64","AQ=="}}},{"doc","{}"}})},new[]{"A"});
    mustDeny("att forged sha",new object[]{put("attachments",new Dictionary<string,object>{{"id","f2"},{"size",1},{"sha256",sh0},{"bytes",new Dictionary<string,object>{{"$b64","AQ=="}}},{"doc","{}"}})},new[]{"A"});
    mustDeny("att no bytes",new object[]{put("attachments",new Dictionary<string,object>{{"id","f2"},{"size",1},{"sha256",sh0},{"doc","{}"}})},new[]{"A"});
    mustDeny("att unknown",new object[]{put("attachments",new Dictionary<string,object>{{"id","f4"},{"size",1},{"sha256",sh0},{"bytes",new Dictionary<string,object>{{"$b64","AA=="}}},{"doc","{}"}})},new[]{"A"});
    // đợt mới của công ty A được đóng dấu A; B không thấy
    db.Tx(new object[]{put("batches",new Dictionary<string,object>{{"id","T|n.xlsx"},{"type","T"},{"filename","n.xlsx"},{"doc","{}"}}),put("batch_files",new Dictionary<string,object>{{"batch_id","T|n.xlsx"},{"bytes",new Dictionary<string,object>{{"$b64","AA=="}}},{"sha256","h"},{"size",1}})},new List<string>{"A"});
    if(j(ids("batches",new[]{"A"}))!="T|n.xlsx,T|x.xlsx"||j(ids("batches",new[]{"B"}))!="T|y.xlsx"||j(ids("batch_files",new[]{"A"}))!="T|n.xlsx,T|x.xlsx")return F(10);
    // tệp trùng nội dung: đồng sở hữu, dữ liệu không đổi
    db.Tx(new object[]{put("attachments",new Dictionary<string,object>{{"id","f2"},{"size",1},{"sha256",sh0},{"bytes",new Dictionary<string,object>{{"$b64","AA=="}}},{"doc","{}"}})},new List<string>{"A"});
    if(j(ids("attachments",new[]{"A"}))!="f1,f2")return F(11);
    db.Tx(new object[]{del("attachments","f1")},new List<string>{"A"}); // A gỡ quyền, B vẫn còn
    if(j(ids("attachments",new[]{"A"}))!="f2"||j(ids("attachments",new[]{"B"}))!="f1,f2")return F(12);
    // công ty B xóa đợt của mình
    db.Tx(new object[]{del("batches","T|y.xlsx")},new List<string>{"B"});
    if(j(ids("batches",new[]{"B"}))!="")return F(13);
   }catch(InvalidOperationException){return F(14);}
   // ===== L3: Danh mục dùng chung nhưng hợp đồng / tờ khai gắn công ty được cách ly theo quan hệ nghiệp vụ =====
   {
    Func<string,object,string,Dictionary<string,object>> party=(id,co,name)=>{var d=new Dictionary<string,object>{{"id",id},{"name",name}};if(co!=null)d["companyId"]=co;return d;};
    Func<string,string,string,Dictionary<string,object>> ctr=(id,exp,buyer)=>new Dictionary<string,object>{{"id",id},{"exporterId",exp},{"buyerId",buyer},{"details",new object[0]}};
    Func<string,string,Dictionary<string,object>> decl=(id,cid)=>new Dictionary<string,object>{{"id",id},{"contractId",cid},{"no",id}};
    Func<object[],object[],object[],string> blob=(cu,ct,cs)=>new JavaScriptSerializer().Serialize(new Dictionary<string,object>{{"customers",cu},{"contracts",ct},{"customs",cs},{"extra","giữ"}});
    var custs=new object[]{party("pA","A","A Co"),party("pB","B","B Co"),party("pX",null,"Đối tác ngoài")};
    var full=blob(custs,new object[]{ctr("k1","pA","pX"),ctr("k2","pB","pX"),ctr("k3","pX","pA"),ctr("k4","pX","pX")},new object[]{decl("d1","k1"),decl("d2","k2"),decl("d3","k4"),decl("d4","k3")});
    Func<string,List<string>,string[],string[]> catIds=(arr,sc,dummy)=>{
     var r=db.Query(new Dictionary<string,object>{{"table","kv"},{"where",new Dictionary<string,object>{{"key","hak.catalog.v1"}}}},sc);
     var rows=(List<Dictionary<string,object>>)r["rows"];if(rows.Count!=1)return new[]{"<none>"};
     var b=(Dictionary<string,object>)new JavaScriptSerializer().DeserializeObject((string)rows[0]["val"]);
     var list=(object[])b[arr];return list.Select(x=>Convert.ToString(((Dictionary<string,object>)x)["id"])).OrderBy(x=>x,StringComparer.Ordinal).ToArray();
    };
    Func<string,Dictionary<string,object>> kvPut=v=>put("kv",new Dictionary<string,object>{{"key","hak.catalog.v1"},{"val",v},{"updated_at",1}});
    db.Tx(new object[]{kvPut(full),
     put("contracts",new Dictionary<string,object>{{"id","k1"},{"exporter_id","pA"},{"doc","{}"}}),put("contracts",new Dictionary<string,object>{{"id","k2"},{"exporter_id","pB"},{"doc","{}"}}),put("contracts",new Dictionary<string,object>{{"id","k4"},{"exporter_id","pX"},{"doc","{}"}}),
     put("customs_decls",new Dictionary<string,object>{{"id","d1"},{"no","d1"},{"contract_id","k1"},{"doc","{}"}}),put("customs_decls",new Dictionary<string,object>{{"id","d2"},{"no","d2"},{"contract_id","k2"},{"doc","{}"}})},null);
    if(j(catIds("contracts",new List<string>{"A"},null))!="k1,k3,k4"||j(catIds("customs",new List<string>{"A"},null))!="d1,d3,d4")return F(50);
    if(j(catIds("contracts",new List<string>{"B"},null))!="k2,k4"||j(catIds("customs",new List<string>{"B"},null))!="d2,d3")return F(51);
    if(j(catIds("contracts",new List<string>{"A","B"},null))!="k1,k2,k3,k4")return F(52);
    if(j(catIds("contracts",null,null))!="k1,k2,k3,k4")return F(53);
    if(j(ids("contracts",new[]{"A"}))!="c1,c2,c3,k1,k4"||j(ids("contracts",new[]{"B"}))!="c1,c2,c3,k2,k4")return F(54); // c1..c3: dữ liệu mẫu cũ chưa có công ty liên quan = dùng chung
    if(j(ids("customs_decls",new[]{"A"}))!="d1")return F(55);
    // A sửa hợp đồng của mình: bản ghi của B vẫn còn nguyên (kể cả extra)
    var viewA=(Dictionary<string,object>)new JavaScriptSerializer().DeserializeObject(((List<Dictionary<string,object>>)db.Query(new Dictionary<string,object>{{"table","kv"},{"where",new Dictionary<string,object>{{"key","hak.catalog.v1"}}}},new List<string>{"A"})["rows"])[0]["val"].ToString());
    var cts=((object[])viewA["contracts"]).ToList();((Dictionary<string,object>)cts[0])["note"]="A sửa";viewA["contracts"]=cts.ToArray();
    db.Tx(new object[]{kvPut(new JavaScriptSerializer().Serialize(viewA))},new List<string>{"A"});
    if(j(catIds("contracts",null,null))!="k1,k2,k3,k4"||j(catIds("customs",null,null))!="d1,d2,d3,d4")return F(56);
    var raw=db.Query(new Dictionary<string,object>{{"table","kv"},{"where",new Dictionary<string,object>{{"key","hak.catalog.v1"}}}},null)["rows"] as List<Dictionary<string,object>>;
    if(!((string)raw[0]["val"]).Contains("A sửa")||!((string)raw[0]["val"]).Contains("giữ"))return F(57);
    // A xóa k1 (của mình) và bỏ d1; k2/d2 của B được giữ dù A không thấy
    var del1=new Dictionary<string,object>(viewA);del1["contracts"]=((object[])viewA["contracts"]).Where(x=>Convert.ToString(((Dictionary<string,object>)x)["id"])!="k1").ToArray();del1["customs"]=((object[])viewA["customs"]).Where(x=>Convert.ToString(((Dictionary<string,object>)x)["id"])!="d1").ToArray();
    db.Tx(new object[]{kvPut(new JavaScriptSerializer().Serialize(del1))},new List<string>{"A"});
    if(j(catIds("contracts",null,null))!="k2,k3,k4"||j(catIds("customs",null,null))!="d2,d3,d4")return F(58);
    Action<string,object[],string[]> denyC=(what,ops,sc)=>{try{db.Tx(ops,new List<string>(sc));throw new InvalidOperationException(what);}catch(HakDbException e){if(e.Code!="scope")throw new InvalidOperationException(what+":"+e.Code);}};
    try{
     var addB=new Dictionary<string,object>(del1);addB["contracts"]=((object[])del1["contracts"]).Concat(new object[]{ctr("k9","pB","pX")}).ToArray();
     denyC("add B contract",new object[]{kvPut(new JavaScriptSerializer().Serialize(addB))},new[]{"A"});
     var k2m=ctr("k2","pB","pX");k2m["note"]="x";
     var modB=new Dictionary<string,object>(del1);modB["contracts"]=((object[])del1["contracts"]).Concat(new object[]{k2m}).ToArray();
     denyC("modify B contract",new object[]{kvPut(new JavaScriptSerializer().Serialize(modB))},new[]{"A"});
     var declB=new Dictionary<string,object>(del1);declB["customs"]=((object[])del1["customs"]).Concat(new object[]{decl("d8","k2")}).ToArray();
     denyC("add decl on B contract",new object[]{kvPut(new JavaScriptSerializer().Serialize(declB))},new[]{"A"});
     denyC("put B contract row",new object[]{put("contracts",new Dictionary<string,object>{{"id","k2"},{"exporter_id","pB"},{"doc","{}"}})},new[]{"A"});
     denyC("del B contract row",new object[]{del("contracts","k2")},new[]{"A"});
     denyC("del B decl row",new object[]{del("customs_decls","d2")},new[]{"A"});
     denyC("clear contracts",new object[]{new Dictionary<string,object>{{"op","clear"},{"table","contracts"},{"confirm",true}}},new[]{"A"});
     denyC("del catalog key",new object[]{del("kv","hak.catalog.v1")},new[]{"A"});
    }catch(InvalidOperationException){return F(59);}
    if(j(catIds("contracts",null,null))!="k2,k3,k4"||j(catIds("customs",null,null))!="d2,d3,d4")return F(60); // không có thay đổi nào lọt qua
    // A thêm hợp đồng + tờ khai của mình: được; rồi gửi khối rỗng: chỉ mục của A / dùng chung bị xóa, mục của B còn nguyên
    var addA=new Dictionary<string,object>(del1);addA["contracts"]=((object[])del1["contracts"]).Concat(new object[]{ctr("k5","pA","pX")}).ToArray();addA["customs"]=((object[])del1["customs"]).Concat(new object[]{decl("d5","k5")}).ToArray();
    db.Tx(new object[]{kvPut(new JavaScriptSerializer().Serialize(addA)),put("contracts",new Dictionary<string,object>{{"id","k5"},{"exporter_id","pA"},{"doc","{}"}})},new List<string>{"A"});
    if(j(catIds("contracts",null,null))!="k2,k3,k4,k5")return F(61);
    db.Tx(new object[]{kvPut(blob(custs,new object[0],new object[0]))},new List<string>{"A"});
    if(j(catIds("contracts",null,null))!="k2"||j(catIds("customs",null,null))!="d2")return F(62);
    if(j(catIds("contracts",new List<string>{"B"},null))!="k2")return F(63);
    // ===== KCS độc lập: các đường vòng đã biết =====
    try{
     db.Tx(new object[]{put("contract_details",new Dictionary<string,object>{{"id","dd1"},{"contract_id","k2"},{"doc","{}"}})},null);
     var flip=new object[]{party("pA","A","A Co"),party("pB","A","B Co"),party("pX",null,"Đối tác ngoài")};
     denyC("flip customer owner",new object[]{kvPut(blob(flip,new object[0],new object[0]))},new[]{"A"});
     denyC("remove customer",new object[]{kvPut(blob(new object[]{party("pA","A","A Co"),party("pX",null,"x")},new object[0],new object[0]))},new[]{"A"});
     denyC("duplicate customer id",new object[]{kvPut(blob(new object[]{party("pA","A","A Co"),party("pB","B","B Co"),party("pB","A","dup"),party("pX",null,"x")},new object[0],new object[0]))},new[]{"A"});
     denyC("catalog not object",new object[]{kvPut("[]")},new[]{"A"});
     denyC("catalog invalid json",new object[]{kvPut("x")},new[]{"A"});
     denyC("catalog non-string",new object[]{put("kv",new Dictionary<string,object>{{"key","hak.catalog.v1"},{"val",5},{"updated_at",1}})},new[]{"A"});
     denyC("del kv by where",new object[]{new Dictionary<string,object>{{"op","del"},{"table","kv"},{"where",new Dictionary<string,object>{{"key","hak.catalog.v1"}}}}},new[]{"A"});
     denyC("del kv by object key",new object[]{new Dictionary<string,object>{{"op","del"},{"table","kv"},{"key",new Dictionary<string,object>{{"key","hak.catalog.v1"}}}}},new[]{"A"});
     denyC("del kv by where+val",new object[]{new Dictionary<string,object>{{"op","del"},{"table","kv"},{"where",new Dictionary<string,object>{{"key","hak.catalog.v1"},{"val",new Dictionary<string,object>{{"gt","a"}}}}}}},new[]{"A"});
     denyC("clear kv",new object[]{new Dictionary<string,object>{{"op","clear"},{"table","kv"},{"confirm",true}}},new[]{"A"});
     denyC("child row of B contract: change parent",new object[]{put("contract_details",new Dictionary<string,object>{{"id","dd1"},{"contract_id","kShared"},{"doc","{\"x\":1}"}})},new[]{"A"});
     denyC("child row of B contract: omit parent",new object[]{put("contract_details",new Dictionary<string,object>{{"id","dd1"},{"doc","{\"x\":1}"}})},new[]{"A"});
     denyC("decl on B contract",new object[]{put("customs_decls",new Dictionary<string,object>{{"id","d77"},{"no","d77"},{"contract_id","k2"},{"doc","{}"}})},new[]{"A"});
    }catch(InvalidOperationException){return F(64);}
    try{db.Query(new Dictionary<string,object>{{"table","kv"},{"where",new Dictionary<string,object>{{"val",new Dictionary<string,object>{{"gt","a"}}}}},{"count",true}},new List<string>{"A"});return F(65);}catch(HakDbException e){if(e.Code!="scope")return F(65);}
    if(j(catIds("contracts",null,null))!="k2"||j(catIds("customs",null,null))!="d2")return F(66);
    // ===== L11: ký tự phân cách '|' trong id không làm lẫn dấu chủ =====
    try{
     var withX=new Dictionary<string,object>((Dictionary<string,object>)new JavaScriptSerializer().DeserializeObject(((List<Dictionary<string,object>>)db.Query(new Dictionary<string,object>{{"table","kv"},{"where",new Dictionary<string,object>{{"key","hak.catalog.v1"}}}},new List<string>{"A"})["rows"])[0]["val"].ToString()));
     withX["contracts"]=((object[])withX["contracts"]).Concat(new object[]{ctr("k2|A","pA","pX")}).ToArray();
     db.Tx(new object[]{kvPut(new JavaScriptSerializer().Serialize(withX))},new List<string>{"A"});
     db.Tx(new object[]{put("contracts",new Dictionary<string,object>{{"id","k2|A"},{"exporter_id","pA"},{"doc","{}"}}),put("contracts",new Dictionary<string,object>{{"id","k2"},{"exporter_id","pB"},{"doc","{}"}})},null);
     var idsA=j(ids("contracts",new[]{"A"}));
     if(idsA.Split(',').Contains("k2")||!idsA.Split(',').Contains("k2|A"))return F(68); // hợp đồng k2|A của A không làm A thấy k2 của B
     denyC("A ghi k2 sau khi tạo k2|A",new object[]{put("contracts",new Dictionary<string,object>{{"id","k2"},{"exporter_id","pB"},{"doc","{\"x\":2}"}})},new[]{"A"});
     db.Tx(new object[]{put("batches",new Dictionary<string,object>{{"id","Q|z"},{"type","Q"},{"filename","z"},{"doc","{}"}})},new List<string>{"B"});
     db.Tx(new object[]{put("batches",new Dictionary<string,object>{{"id","Q"},{"type","Q"},{"filename",""},{"doc","{}"}}),del("batches","Q")},new List<string>{"A"});
     if(!j(ids("batches",new[]{"B"})).Split(',').Contains("Q|z"))return F(69); // xóa đợt Q của A không xóa dấu chủ của Q|z
     denyC("A ghi đợt Q|z của B",new object[]{put("batches",new Dictionary<string,object>{{"id","Q|z"},{"type","Q"},{"filename","z"},{"doc","{\"x\":3}"}})},new[]{"A"});
     try{db.Tx(new object[]{put("batches",new Dictionary<string,object>{{"id","Q2"},{"type","Q"},{"filename","2"},{"doc","{}"}})},new List<string>{"A|B"});return F(70);}catch(HakDbException e){if(e.Code!="scope")return F(70);}
     try{db.OwnershipAssign("batches","Q|z","A|B","tester","đối chiếu hồ sơ giấy",null);return F(71);}catch(HakDbException){}
     db.Tx(new object[]{del("batches","Q|z")},new List<string>{"B"}); // dọn dữ liệu thử để các bước sau giữ nguyên trạng thái
    }catch(InvalidOperationException){return F(72);}
   }
   // xác minh thủ công: báo cáo thấy bản ghi chưa xác định; gán owner có căn cứ làm công ty đó thấy được
   var rep=db.OwnershipReport();
   if(((List<object>)rep["batches"]).Count!=2||((List<object>)rep["attachments"]).Count!=2)return F(40);
   db.OwnershipAssign("batches","T|w.xlsx","A","tester","đối chiếu hồ sơ giấy",null);
   db.OwnershipAssign("batches","T|z.xlsx","B","tester","đối chiếu hồ sơ giấy",null);
   if(j(ids("batches",new[]{"A"}))!="T|n.xlsx,T|w.xlsx,T|x.xlsx"||j(ids("batches",new[]{"B"}))!="T|z.xlsx")return F(41);
   try{db.OwnershipAssign("batches","none","A","tester","đối chiếu hồ sơ giấy",null);return F(42);}catch(HakDbException){}
   try{db.OwnershipAssign("batches","T|x.xlsx","B","tester","đối chiếu hồ sơ giấy",null);return F(45);}catch(HakDbException){}
   try{db.OwnershipAssign("batches","T|n.xlsx","B","tester","đối chiếu hồ sơ giấy",new List<string>{"A"});return F(46);}catch(HakDbException){}
   try{db.OwnershipAssign("batches","T|w.xlsx","A","tester"," ",null);return F(43);}catch(HakDbException){}
   if(Convert.ToInt64(db.Query(new Dictionary<string,object>{{"table","audit_log"},{"count",true},{"where",new Dictionary<string,object>{{"action","ownership-assign"}}}},null)["total"])!=2)return F(44);
   // quay lui: bỏ dấu chủ sở hữu, đường cũ trở lại như trước, dữ liệu còn nguyên
   var cnt=db.Counts();
   db.OwnershipRollback();
   if(((List<Dictionary<string,object>>)db.Query(new Dictionary<string,object>{{"table","attachments"}},new List<string>{"A"})["rows"]).Count!=4)return F(15);
   foreach(var kv in cnt)if(kv.Key!="meta"&&Convert.ToInt64(db.Counts()[kv.Key])!=Convert.ToInt64(kv.Value))return F(16);
   return true;
  }}catch(Exception ex){Console.Error.WriteLine(ex.ToString());return F(17);}
  finally{try{Directory.Delete(dir,true);}catch{}}
 }
 // Synthetic SQLite only; no production database or environment override.
 static bool OwnedQuerySelfTest(){
  string dir=Path.Combine(Path.GetTempPath(),"hak-owned-"+Guid.NewGuid().ToString("N"));
  Directory.CreateDirectory(dir);
  try{using(var db=HakDb.Open(Path.Combine(dir,"test.db"),SchemaSqlText())){
   var ops=new List<object>();
   foreach(var id in new[]{"A","B","C","unknown"}){
    ops.Add(new Dictionary<string,object>{{"op","put"},{"table","archive_records"},{"row",new Dictionary<string,object>{{"id",id},{"company_id",id=="unknown"?null:id},{"meta","{}"}}}});
    ops.Add(new Dictionary<string,object>{{"op","put"},{"table","archive_data"},{"row",new Dictionary<string,object>{{"record_id",id},{"payload","{}"}}}});
    ops.Add(new Dictionary<string,object>{{"op","put"},{"table","archive_tickets"},{"row",new Dictionary<string,object>{{"record_id",id},{"idx",1}}}});
   }
   db.Tx(ops.ToArray(),null);
   foreach(var table in new[]{"archive_records","archive_data","archive_tickets"}){
    var q=new Dictionary<string,object>{{"table",table},{"count",true}};
    foreach(var active in new[]{"A","B","C","A"}){
     var result=db.QueryOwned(q,new List<string>{active});
     if(Convert.ToInt64(result["total"])!=1)return false;
     var rows=(List<Dictionary<string,object>>)result["rows"];
     if(rows.Count!=1||Convert.ToString(rows[0][table=="archive_records"?"id":"record_id"])!=active)return false;
    }
    if(Convert.ToInt64(db.QueryOwned(q,new List<string>{"A","B"})["total"])!=2)return false;
    q["where"]=new Dictionary<string,object>{{table=="archive_records"?"id":"record_id","unknown"}};
    if(Convert.ToInt64(db.QueryOwned(q,new List<string>{"A","B","C"})["total"])!=0)return false;
   }
   if(!ContractChainOwnershipSelfTest(db))return false;
   foreach(var table in new[]{"kv","attachments","record_versions","batches","batch_files","bkls_templates"}){
    try{db.QueryOwned(new Dictionary<string,object>{{"table",table}},new List<string>{"A"});return false;}
    catch(HakDbException e){if(e.Code!="scope")return false;}
   }
   try{db.QueryOwned(new Dictionary<string,object>{{"table","archive_records"}},null);return false;}
   catch(HakDbException e){if(e.Code!="scope")return false;}
   Func<string,string,Dictionary<string,object>> put=(id,owner)=>new Dictionary<string,object>{{"op","put"},{"table","archive_records"},{"row",new Dictionary<string,object>{{"id",id},{"company_id",owner},{"meta","{}"}}}};
   Func<string,string,Dictionary<string,object>> del=(table,id)=>new Dictionary<string,object>{{"op","del"},{"table",table},{"key",id}};
   db.TxOwned(new object[]{put("A-new","A")},"A");
   foreach(var forbidden in new object[]{put("B","A"),put("unknown","A"),put("A","B"),put("bad",null),del("archive_records","B"),del("archive_data","B"),new Dictionary<string,object>{{"op","clear"},{"table","archive_records"},{"confirm",true}},new Dictionary<string,object>{{"op","del"},{"table","archive_records"},{"where",new Dictionary<string,object>{{"company_id","A"}}}}}){
    try{db.TxOwned(new object[]{put("rollback","A"),forbidden},"A");return false;}
    catch(HakDbException e){if(e.Code!="scope")return false;}
    if(Convert.ToInt64(db.QueryOwned(new Dictionary<string,object>{{"table","archive_records"},{"count",true},{"where",new Dictionary<string,object>{{"id","rollback"}}}},new List<string>{"A"})["total"])!=0)return false;
   }
   db.TxOwned(new object[]{del("archive_records","A-new")},"A");
   string backup=Path.Combine(dir,"snapshot.db");
   File.WriteAllText(backup+".part","unrelated staging");
   var saved=db.Backup(backup);string dbid=db.Meta("database_id");
   if((string)saved["databaseId"]!=dbid||File.ReadAllText(backup+".part")!="unrelated staging")return false;
   byte[] before=File.ReadAllBytes(backup);
   if(HakDb.InspectSnapshot(backup,dbid)!=dbid||!before.SequenceEqual(File.ReadAllBytes(backup)))return false;
   try{HakDb.InspectSnapshot(backup,Guid.NewGuid().ToString("D"));return false;}catch(HakDbException){}
   if(!before.SequenceEqual(File.ReadAllBytes(backup)))return false;
   try{db.Backup(backup);return false;}catch(HakDbException e){if(e.Code!="bad-request")return false;}
   if(!before.SequenceEqual(File.ReadAllBytes(backup)))return false;
   var identity=new HakDb.BackupIdentity{productId="com.hakgroup.xuathang",databaseId=dbid,owners=new Dictionary<string,string>{{"A","0000000001"},{"B","0000000002"}}};
   // Synthetic registry binding only; production provenance is not inferred.
   identity.owners.Add("C","0000000003");
   string sidecar=PersistBackupManifest(backup,identity);
   byte[] sidecarBytes=File.ReadAllBytes(sidecar);
   var persisted=new JavaScriptSerializer().Deserialize<HakDb.BackupManifestV2>(File.ReadAllText(sidecar,Encoding.UTF8));
   if(!HakDb.ValidateManifestV2(backup,persisted,identity))return false;
   try{PersistBackupManifest(backup,identity);return false;}catch(IOException){}
   if(!sidecarBytes.SequenceEqual(File.ReadAllBytes(sidecar)))return false;
   var manifest=HakDb.BuildManifestV2(backup,identity);
   if(!HakDb.ValidateManifestV2(backup,manifest,identity))return false;
   identity.databaseId=Guid.NewGuid().ToString("D");
   if(HakDb.ValidateManifestV2(backup,manifest,identity))return false;
   identity.owners["A"]="0000000003";
   try{HakDb.ValidateManifestV2(backup,manifest,identity);return false;}catch(HakDbException e){if(e.Code!="scope")return false;}
   identity.owners["A"]="0000000001";identity.productId="other.product";
   try{HakDb.ValidateManifestV2(backup,manifest,identity);return false;}catch(HakDbException e){if(e.Code!="scope")return false;}
   identity.productId="com.hakgroup.xuathang";
   var savedFiles=manifest.files;
   manifest.files=null;
   try{HakDb.ValidateManifestV2(backup,manifest,identity);return false;}catch(HakDbException e){if(e.Code!="scope")return false;}
   manifest.files=savedFiles;
   manifest.sha256=new string('0',64);
   manifest.files[0].sha256=manifest.sha256;
   try{HakDb.ValidateManifestV2(backup,manifest,identity);return false;}catch(HakDbException e){if(e.Code!="io")return false;}
   if(!before.SequenceEqual(File.ReadAllBytes(backup)))return false;
   // Retention regression: never remove unknown or unrelated snapshots.
   string retention=Path.Combine(dir,"retention");Directory.CreateDirectory(retention);
   string old=Path.Combine(retention,"HAK_SQLite_20260101-000000.db");
   string foreign=Path.Combine(retention,"HAK_SQLite_20260102-000000.db");
   string corrupt=Path.Combine(retention,"HAK_SQLite_20260103-000000.db");
   string legacy=Path.Combine(retention,"HAK_SQLite_20260104-000000.db");
   WriteRotationProof(old,db.Backup(old));
   using(var other=HakDb.Open(Path.Combine(dir,"foreign.db"),SchemaSqlText())){
    if(other.Meta("database_id")==dbid)return false;
    other.Backup(foreign);
   }
   File.WriteAllText(corrupt,"not a database");
   // Same database identity alone is insufficient for rotation.
   db.Backup(legacy);
   string altered=Path.Combine(retention,"HAK_SQLite_20260102-010000.db");
   WriteRotationProof(altered,db.Backup(altered));
   File.WriteAllBytes(RotationProofPath(altered),new byte[]{1,2,3});
   string copied=Path.Combine(retention,"HAK_SQLite_20260102-020000.db");
   File.Copy(old,copied);
   File.Copy(RotationProofPath(old),RotationProofPath(copied));
   string interrupted=Path.Combine(retention,"HAK_SQLite_20260102-030000.db");
   WriteRotationProof(interrupted,db.Backup(interrupted));
   File.WriteAllText(interrupted+"-journal","unverified journal");
   var preserve=new[]{foreign,corrupt,legacy,altered,RotationProofPath(altered),copied,RotationProofPath(copied),
    interrupted,RotationProofPath(interrupted),interrupted+"-journal"};
   var bytes=preserve.Select(p=>File.ReadAllBytes(p)).ToArray();
   File.SetLastWriteTimeUtc(old,DateTime.UtcNow.AddDays(30));
   var rotated=BackupToDir(db,new Dictionary<string,object>{{"name","HAK_SQLite_20260105-000000.db"},{"keep",1}},retention);
   if(!File.Exists((string)rotated["path"])||!File.Exists(RotationProofPath((string)rotated["path"]))||File.Exists(old)||File.Exists(RotationProofPath(old)))return false;
   var removed=(List<string>)rotated["removed"];
   if(removed.Count!=1||removed[0]!=Path.GetFileName(old))return false;
   for(int i=0;i<preserve.Length;i++)if(!File.Exists(preserve[i])||!bytes[i].SequenceEqual(File.ReadAllBytes(preserve[i])))return false;
   string target=Path.Combine(retention,"hak.db");
   db.Backup(target);
   using(var walTarget=HakDb.Open(target,SchemaSqlText(),dbid)){
    if(walTarget.Meta("database_id")!=dbid)return false;
   }
   File.WriteAllText(target+".identity",dbid);
   string source=(string)rotated["path"];
   var targetBytes=File.ReadAllBytes(target);
   if(PreflightSqliteRestore(retention,source)!=dbid)return false;
   foreach(var invalid in new[]{target,foreign,legacy,altered,copied,interrupted,"relative.db"}){
    try{PreflightSqliteRestore(retention,invalid);return false;}
    catch(InvalidDataException){}catch(IOException){}catch(CryptographicException){}catch(HakDbException){}
   }
   if(!RestorePreparationSelfTest(retention,source,target,dbid,targetBytes))return false;
   File.WriteAllText(target+".identity",Guid.NewGuid().ToString("D"));
   try{PreflightSqliteRestore(retention,source);return false;}catch(HakDbException){}
   if(!targetBytes.SequenceEqual(File.ReadAllBytes(target)))return false;
   return Convert.ToInt64(db.Counts()["archive_records"])==4;
  }}finally{Directory.Delete(dir,true);}
 }
 static bool RestorePreparationSelfTest(string dataDir,string source,string target,string dbid,byte[] targetBytes){
  var originalSource=File.ReadAllBytes(source);
  var originalProof=File.ReadAllBytes(RotationProofPath(source));
  var originalBinding=File.ReadAllBytes(target+".identity");
  var stageRoot=Path.Combine(dataDir,"restore-staging");
  using(var activePrepare=new FileStream(RestorePreparationLockPath(dataDir),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None)){
   try{PrepareSqliteRestore(dataDir,source);return false;}catch(IOException){}
  }
  using(var activeWriter=new FileStream(target,FileMode.Open,FileAccess.ReadWrite,FileShare.ReadWrite)){
   try{PrepareSqliteRestore(dataDir,source);return false;}catch(IOException){}
  }
  File.WriteAllText(target+"-wal","uncheckpointed");
  try{PrepareSqliteRestore(dataDir,source);return false;}catch(HakDbException){}
  if(File.ReadAllText(target+"-wal")!="uncheckpointed")return false;
  File.Delete(target+"-wal");
  if(Directory.Exists(stageRoot))return false;
  File.WriteAllText(stageRoot,"blocked staging path");
  try{PrepareSqliteRestore(dataDir,source);return false;}catch(IOException){}
  if(File.ReadAllText(stageRoot)!="blocked staging path")return false;
  File.Delete(stageRoot);
  var operation=PrepareSqliteRestore(dataDir,source);
  var prepared=Path.Combine(stageRoot,operation);
  if(Directory.GetDirectories(stageRoot).Length!=1||Directory.Exists(prepared+".part"))return false;
  var staged=Path.Combine(prepared,"snapshot.db");
  if(!originalSource.SequenceEqual(File.ReadAllBytes(staged))||HakDb.InspectSnapshot(staged,dbid)!=dbid)return false;
  if(VerifyPreparedSqliteRestore(dataDir,operation)!=dbid)return false;
  File.AppendAllText(staged,"changed");
  try{VerifyPreparedSqliteRestore(dataDir,operation);return false;}catch(InvalidDataException){}
  File.WriteAllBytes(staged,originalSource);
  var journalPath=Path.Combine(prepared,"restore.journal");
  var originalJournal=File.ReadAllBytes(journalPath);
  File.WriteAllBytes(journalPath,new byte[]{1,2,3});
  try{VerifyPreparedSqliteRestore(dataDir,operation);return false;}catch(CryptographicException){}
  File.WriteAllBytes(journalPath,originalJournal);
  try{VerifyPreparedSqliteRestore(dataDir,operation+".part");return false;}catch(HakDbException){}
  File.AppendAllText(target,"changed");
  try{VerifyPreparedSqliteRestore(dataDir,operation);return false;}catch(InvalidDataException){}
  File.WriteAllBytes(target,targetBytes);
  if(VerifyPreparedSqliteRestore(dataDir,operation)!=dbid)return false;
  return targetBytes.SequenceEqual(File.ReadAllBytes(target))&&originalSource.SequenceEqual(File.ReadAllBytes(source))&&
   originalProof.SequenceEqual(File.ReadAllBytes(RotationProofPath(source)))&&originalBinding.SequenceEqual(File.ReadAllBytes(target+".identity"))&&
   !new[]{"-wal","-shm","-journal"}.Any(suffix=>File.Exists(target+suffix));
 }

 // Synthetic SQLite only. Exercises cutover, post-check, rollback, injected faults, crash
 // recovery and refusal while the database or the operation lock is held.
 static bool SqliteRestoreCutoverSelfTest(){
  string dir=Path.Combine(Path.GetTempPath(),"hak-cutover-"+Guid.NewGuid().ToString("N"));
  Directory.CreateDirectory(dir);
  RestoreFault=null;
  try{
   var data=Path.Combine(dir,"data");var backups=Path.Combine(dir,"backups");
   Directory.CreateDirectory(data);Directory.CreateDirectory(backups);
   var target=Path.Combine(data,"hak.db");
   var source=Path.Combine(backups,"HAK_SQLite_20260105-000000.db");
   var staging=Path.Combine(data,"restore-staging");
   string dbid;
   Func<string,Dictionary<string,object>> put=rid=>new Dictionary<string,object>{{"op","put"},{"table","archive_records"},{"row",new Dictionary<string,object>{{"id",rid},{"company_id","A"},{"meta","{}"}}}};
   using(var work=HakDb.Open(Path.Combine(dir,"work.db"),SchemaSqlText())){
    dbid=work.Meta("database_id");
    work.Tx(new object[]{put("r1")},null);
    work.Backup(target);
    File.WriteAllText(target+".identity",dbid);
    work.Tx(new object[]{put("r2"),put("r3")},null);
    WriteRotationProof(source,work.Backup(source));
   }
   var original=File.ReadAllBytes(target);
   var snapshot=File.ReadAllBytes(source);
   Func<string,long> recordsOf=path=>{
    var copy=Path.Combine(dir,"count-"+Guid.NewGuid().ToString("N")+".db");
    File.Copy(path,copy);
    try{using(var h=HakDb.Open(copy,SchemaSqlText(),dbid))return Convert.ToInt64(h.Counts()["archive_records"]);}
    finally{foreach(var sfx in new[]{"","-wal","-shm"})try{File.Delete(copy+sfx);}catch(IOException){}}
   };
   if(recordsOf(target)!=1||recordsOf(source)!=3)return false;
   Action reset=()=>{
    RestoreFault=null;
    foreach(var sfx in new[]{"-wal","-shm","-journal"})if(File.Exists(target+sfx))File.Delete(target+sfx);
    File.WriteAllBytes(target,original);
    foreach(var f in Directory.GetFiles(data,"hak.db.rollback-*"))File.Delete(f);
    if(Directory.Exists(staging))Directory.Delete(staging,true);
   };
   Func<string,string> phaseOf=op=>Convert.ToString(Get(ReadRestoreJournalEntry(staging,Path.Combine(staging,op),op),"phase",null));
   // 1) Success: swapped, checked, committed, original preserved, not repeatable.
   reset();
   var operation=PrepareSqliteRestore(data,source);
   if(ApplyPreparedSqliteRestore(data,operation)!=dbid)return false;
   if(!snapshot.SequenceEqual(File.ReadAllBytes(target))||recordsOf(target)!=3||phaseOf(operation)!="committed")return false;
   if(File.Exists(RestoreRollbackPath(data,operation))||!original.SequenceEqual(File.ReadAllBytes(Path.Combine(staging,operation,"previous-database.db"))))return false;
   try{ApplyPreparedSqliteRestore(data,operation);return false;}catch(Exception){}
   if(!snapshot.SequenceEqual(File.ReadAllBytes(target)))return false;
   // 2) Failure at every pre-commit point rolls back at once and keeps the rejected copy.
   foreach(var point in new[]{"after-cutover-journal","after-target-moved","after-staged-moved","corrupt-after-swap","after-postcheck"}){
    reset();
    operation=PrepareSqliteRestore(data,source);
    RestoreFault=point;
    try{ApplyPreparedSqliteRestore(data,operation);return false;}catch(IOException){}catch(InvalidDataException){}
    RestoreFault=null;
    if(!original.SequenceEqual(File.ReadAllBytes(target))||phaseOf(operation)!="rolled-back"||File.Exists(RestoreRollbackPath(data,operation)))return false;
    var movedStaged=point!="after-cutover-journal"&&point!="after-target-moved";
    if(movedStaged&&!File.Exists(Path.Combine(staging,operation,"rejected.db")))return false;
    if(RestoreHasSidecars(target))return false;
   }
   // 3) Simulated process death before the commit point: recovery restores the original.
   foreach(var point in new[]{"after-cutover-journal","after-target-moved","after-staged-moved","after-postcheck"}){
    reset();
    operation=PrepareSqliteRestore(data,source);
    RestoreFault="crash-"+point;
    try{ApplyPreparedSqliteRestore(data,operation);return false;}catch(RestoreCrash){}
    RestoreFault=null;
    var recovered=RecoverInterruptedSqliteRestores(data);
    if(recovered.Count!=1||recovered[0]!=operation+":rolled-back")return false;
    if(!original.SequenceEqual(File.ReadAllBytes(target))||phaseOf(operation)!="rolled-back"||File.Exists(RestoreRollbackPath(data,operation)))return false;
    if(RecoverInterruptedSqliteRestores(data).Count!=0)return false;
   }
   // 4) Process death after the commit point: the restored database stays, cleanup finishes.
   reset();
   operation=PrepareSqliteRestore(data,source);
   RestoreFault="crash-after-commit";
   try{ApplyPreparedSqliteRestore(data,operation);return false;}catch(RestoreCrash){}
   RestoreFault=null;
   if(phaseOf(operation)!="committed"||!File.Exists(RestoreRollbackPath(data,operation)))return false;
   var finalized=RecoverInterruptedSqliteRestores(data);
   if(finalized.Count!=1||finalized[0]!=operation+":finalized")return false;
   if(!snapshot.SequenceEqual(File.ReadAllBytes(target))||File.Exists(RestoreRollbackPath(data,operation)))return false;
   if(!original.SequenceEqual(File.ReadAllBytes(Path.Combine(staging,operation,"previous-database.db"))))return false;
   // 5) Refusals leave the database untouched: operation lock held, database open, sidecar present, bad id.
   reset();
   operation=PrepareSqliteRestore(data,source);
   using(var hold=new FileStream(RestorePreparationLockPath(data),FileMode.Open,FileAccess.ReadWrite,FileShare.None)){
    try{ApplyPreparedSqliteRestore(data,operation);return false;}catch(IOException){}
    if(RecoverInterruptedSqliteRestores(data).Count!=0)return false;
   }
   using(var writer=new FileStream(target,FileMode.Open,FileAccess.ReadWrite,FileShare.ReadWrite)){
    try{ApplyPreparedSqliteRestore(data,operation);return false;}catch(IOException){}
   }
   File.WriteAllText(target+"-wal","uncheckpointed");
   try{ApplyPreparedSqliteRestore(data,operation);return false;}catch(HakDbException){}
   File.Delete(target+"-wal");
   foreach(var bad in new[]{"../x",operation+".part","",Guid.NewGuid().ToString("D")})
    try{ApplyPreparedSqliteRestore(data,bad);return false;}catch(HakDbException){}
   if(!original.SequenceEqual(File.ReadAllBytes(target))||phaseOf(operation)!="prepared")return false;
   // ... and the prepared operation still applies afterwards.
   if(ApplyPreparedSqliteRestore(data,operation)!=dbid||!snapshot.SequenceEqual(File.ReadAllBytes(target)))return false;
   // 6) An untrustworthy journal fails closed: recovery throws and changes nothing.
   reset();
   operation=PrepareSqliteRestore(data,source);
   File.WriteAllBytes(Path.Combine(staging,operation,"restore.journal"),new byte[]{1,2,3});
   try{RecoverInterruptedSqliteRestores(data);return false;}catch(CryptographicException){}
   return original.SequenceEqual(File.ReadAllBytes(target))&&!RestoreHasSidecars(target);
  }finally{RestoreFault=null;try{Directory.Delete(dir,true);}catch(IOException){}}
 }
 // Publish a manifest only after validating the immutable snapshot. This is
 // a storage primitive, not a substitute for trusted registry authorization.
 static string PersistBackupManifest(string snapshot,HakDb.BackupIdentity verified){
  var manifest=HakDb.BuildManifestV2(snapshot,verified);
  if(!HakDb.ValidateManifestV2(snapshot,manifest,verified))throw new HakDbException("scope","Backup lineage mismatch.");
  string target=snapshot+".manifest.json";
  string temp=target+"."+Guid.NewGuid().ToString("N")+".part";
  try{
   byte[] raw=Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(manifest));
   using(var stream=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
    stream.Write(raw,0,raw.Length);stream.Flush(true);
   }
   var read=new JavaScriptSerializer().Deserialize<HakDb.BackupManifestV2>(File.ReadAllText(temp,Encoding.UTF8));
   if(!HakDb.ValidateManifestV2(snapshot,read,verified))throw new HakDbException("scope","Backup manifest verification failed.");
   File.Move(temp,target); // no overwrite; incomplete backup is not verified
   return target;
  }finally{try{if(File.Exists(temp))File.Delete(temp);}catch{}}
 }
 /* Manifest V2 trong luồng thật: danh tính hiện tại = sản phẩm + databaseId của kho + MST theo từng công ty trong sổ giấy phép đã xác minh bằng chữ ký. */
 static HakDb.BackupIdentity CurrentBackupIdentity(string dataDir,string databaseId){
  var state=new NativeLicenseRegistry(Path.Combine(dataDir,"native-licenses.bin")).Load();
  if(state==null||state.Entries==null||state.Entries.Count==0)return null;
  var owners=new Dictionary<string,string>(StringComparer.Ordinal);
  foreach(var e in state.Entries)owners[e.CompanyId]=e.Tax;
  return new HakDb.BackupIdentity{productId="com.hakgroup.xuathang",databaseId=databaseId,owners=owners};
 }
 /* Trả true khi có manifest và hợp lệ; false khi bản sao cũ chưa có manifest (chỉ dựa vào xác nhận quản lý bản sao). Ném lỗi khi sai sản phẩm, MST, schema, checksum, databaseId hoặc manifest hỏng. */
 internal static bool VerifyRestoreManifest(string snapshot,HakDb.BackupIdentity current){
  string sidecar=snapshot+".manifest.json";
  if(!File.Exists(sidecar))return false;
  if((File.GetAttributes(sidecar)&FileAttributes.ReparsePoint)!=0||new FileInfo(sidecar).Length>1024*1024)throw new HakDbException("scope","Backup manifest is not a regular file.");
  if(current==null)throw new HakDbException("scope","Backup manifest cannot be bound: no verified licences on this installation.");
  HakDb.BackupManifestV2 manifest;
  try{manifest=new JavaScriptSerializer().Deserialize<HakDb.BackupManifestV2>(File.ReadAllText(sidecar,Encoding.UTF8));}
  catch(Exception){throw new HakDbException("scope","Backup manifest is corrupt.");}
  if(!HakDb.ValidateManifestV2(snapshot,manifest,current))throw new HakDbException("scope","Backup belongs to a different database; explicit replacement approval required.");
  return true;
 }
 static bool BackupManifestRestoreSelfTest(){
  string dir=Path.Combine(Path.GetTempPath(),"hak-manifest-"+Guid.NewGuid().ToString("N"));
  Directory.CreateDirectory(dir);
  try{
   string snap=Path.Combine(dir,"HAK_SQLite_20260105-000000.db");string dbid;
   using(var work=HakDb.Open(Path.Combine(dir,"work.db"),SchemaSqlText())){dbid=work.Meta("database_id");work.Backup(snap);}
   Func<string,string,HakDb.BackupIdentity> id=(mst,product)=>new HakDb.BackupIdentity{productId=product,databaseId=dbid,owners=new Dictionary<string,string>{{"A",mst}}};
   var good=id("0401447476","com.hakgroup.xuathang");
   if(VerifyRestoreManifest(snap,good))return false;                       // chưa có manifest: bản cũ, không chặn
   PersistBackupManifest(snap,good);
   if(!VerifyRestoreManifest(snap,good))return false;                       // hợp lệ
   try{VerifyRestoreManifest(snap,id("0401447477","com.hakgroup.xuathang"));return false;}catch(HakDbException e){if(e.Code!="scope")return false;}   // sai MST
   try{VerifyRestoreManifest(snap,id("0401447476","com.other.product"));return false;}catch(HakDbException e){if(e.Code!="scope")return false;}       // sai sản phẩm
   try{VerifyRestoreManifest(snap,null);return false;}catch(HakDbException e){if(e.Code!="scope")return false;}                                      // không có giấy phép để ràng buộc
   var other=id("0401447476","com.hakgroup.xuathang");other.databaseId=Guid.NewGuid().ToString("D");
   try{VerifyRestoreManifest(snap,other);return false;}catch(HakDbException){}                                                                        // sai databaseId
   byte[] original=File.ReadAllBytes(snap);
   var tampered=(byte[])original.Clone();tampered[tampered.Length/2]^=0xFF;File.WriteAllBytes(snap,tampered);
   try{VerifyRestoreManifest(snap,good);return false;}catch(HakDbException){}                                                                         // sai checksum
   File.WriteAllBytes(snap,original);
   if(!VerifyRestoreManifest(snap,good))return false;                       // khôi phục lại nguyên vẹn thì đạt
   File.WriteAllText(snap+".manifest.json","{ không phải json");
   try{VerifyRestoreManifest(snap,good);return false;}catch(HakDbException e){if(e.Code!="scope")return false;}                                      // manifest hỏng
   return true;
  }catch(Exception e){Console.Error.WriteLine("backup-manifest selftest: "+e.GetType().Name+": "+e.Message);return false;}
  finally{try{Directory.Delete(dir,true);}catch{}}
 }
 static string SchemaSqlText(){using(var rs=Assembly.GetExecutingAssembly().GetManifestResourceStream("hak.schema.v1.sql"))using(var rd=new StreamReader(rs,Encoding.UTF8))return rd.ReadToEnd();}
 /* L-25: không đưa đường dẫn tuyệt đối của máy chủ (ổ đĩa, thư mục người dùng) vào thông báo lỗi trả về trình duyệt. */
 static string HidePaths(string m){if(m==null)return m;return System.Text.RegularExpressions.Regex.Replace(m,@"(?:[A-Za-z]:|\\\\[^\\/\s]+)[\\/][^\s\""':]*","[đường dẫn đã ẩn]");}
 static string FsReason(Exception e){if(e is UnauthorizedAccessException)return "không đủ quyền ghi";if(e is DirectoryNotFoundException||e is DriveNotFoundException)return "ổ đĩa hoặc thư mục cha không tồn tại";if(e is PathTooLongException)return "đường dẫn quá dài";if(e is IOException){int hr=e.HResult&0xFFFF;if(hr==112||hr==39)return "ổ đĩa đầy";if(hr==80||hr==183||hr==267)return "đường dẫn này là một tệp, không phải thư mục";}return "lỗi hệ thống tệp";}
 static readonly byte[] RotationProofEntropy=Encoding.UTF8.GetBytes("com.hakgroup.xuathang/sqlite-backup-retention/v1");
 static string RotationProofPath(string snapshot){return snapshot+".retention";}
 static string RotationProofText(string snapshot,string databaseId,long size,string hash){
  return String.Join("\n",Path.GetFullPath(snapshot),databaseId,size.ToString(System.Globalization.CultureInfo.InvariantCulture),hash);
 }
 static void WriteRotationProof(string snapshot,Dictionary<string,object> result){
  string target=RotationProofPath(snapshot);
  string temp=target+"."+Guid.NewGuid().ToString("N")+".part";
  try{
   var text=RotationProofText(snapshot,(string)result["databaseId"],Convert.ToInt64(result["size"]),(string)result["sha256"]);
   var proof=ProtectedData.Protect(Encoding.UTF8.GetBytes(text),RotationProofEntropy,DataProtectionScope.CurrentUser);
   using(var stream=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
    stream.Write(proof,0,proof.Length);stream.Flush(true);
   }
   File.Move(temp,target);
  }finally{try{if(File.Exists(temp))File.Delete(temp);}catch{}}
 }
 static string HashSqliteStream(Stream input){
  using(var hash=SHA256.Create())
   return BitConverter.ToString(hash.ComputeHash(input)).Replace("-","").ToLowerInvariant();
 }
 static string CheckRotationProof(string snapshot,string databaseId){
  var proof=new FileInfo(RotationProofPath(snapshot));
  if(!proof.Exists||proof.Length<1||proof.Length>65536||(proof.Attributes&FileAttributes.ReparsePoint)!=0||
     (File.GetAttributes(snapshot)&FileAttributes.ReparsePoint)!=0)
   throw new InvalidDataException("Missing or invalid backup retention proof.");
  var recorded=Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(proof.FullName),RotationProofEntropy,DataProtectionScope.CurrentUser));
  string digest;
  using(var input=File.OpenRead(snapshot)){
   digest=HashSqliteStream(input);
   if(!String.Equals(recorded,RotationProofText(snapshot,databaseId,input.Length,digest),StringComparison.Ordinal))
    throw new InvalidDataException("Backup retention proof does not match snapshot.");
  }
  HakDb.InspectSnapshot(snapshot,databaseId);
  return digest;
 }
 static string ResolveSqliteRestoreSource(string snapshot){
  var separator=Path.DirectorySeparatorChar;
  bool hasPrefix=!String.IsNullOrWhiteSpace(snapshot)&&snapshot.Length>=3;
  bool drive=hasPrefix&&Char.IsLetter(snapshot[0])&&snapshot[1]==':'&&
   (snapshot[2]==separator||snapshot[2]==Path.AltDirectorySeparatorChar);
  bool network=hasPrefix&&snapshot[0]==separator&&snapshot[1]==separator&&snapshot[2]!='?'&&snapshot[2]!='.';
  if(!drive&&!network)
   throw new HakDbException("bad-request","Cần đường dẫn đầy đủ đến bản sao SQLite.");
  return Path.GetFullPath(snapshot);
 }
 static string ReadRestoreTargetIdentity(string target){
  var binding=new FileInfo(target+".identity");
  if(!binding.Exists||binding.Length<36||binding.Length>64||(binding.Attributes&FileAttributes.ReparsePoint)!=0||
     (File.GetAttributes(target)&FileAttributes.ReparsePoint)!=0)
   throw new HakDbException("scope","Thiếu hoặc sai định danh cơ sở dữ liệu đích.");
  var id=File.ReadAllText(binding.FullName,Encoding.UTF8).Trim();
  using(var pinned=File.OpenRead(target))HakDb.InspectSnapshot(target,id,true);
  return id;
 }
 static void AssertSeparateRestoreSource(string source,string target){
  if(String.Equals(source,target,StringComparison.OrdinalIgnoreCase))
   throw new HakDbException("bad-request","Hãy chọn bản sao SQLite ở ngoài đường dẫn cơ sở dữ liệu đang dùng.");
 }
 // Validation only: never initializes the live store or changes the database.
 static string PreflightSqliteRestore(string dataDir,string snapshot){
  var source=ResolveSqliteRestoreSource(snapshot);
  var target=Path.GetFullPath(Path.Combine(dataDir,"hak.db"));
  AssertSeparateRestoreSource(source,target);
  var id=ReadRestoreTargetIdentity(target);
  CheckRotationProof(source,id);
  return id;
 }
 static string RestorePreparationLockPath(string dataDir){
  return Path.Combine(dataDir,"sqlite-restore-prepare.lock");
 }
 static byte[] RestorePreparationEntropy(string folder,string operation){
  return Encoding.UTF8.GetBytes("com.hakgroup.xuathang/sqlite-restore-prepare/v1/"+folder.ToUpperInvariant()+"/"+operation);
 }
 // The only published state is "prepared". There is no cutover or authorization
 // grant. A future approval must bind the owner and recheck the current target.
 static string PrepareSqliteRestore(string dataDir,string snapshot){
  var root=Path.GetFullPath(dataDir);
  var source=ResolveSqliteRestoreSource(snapshot);
  var target=Path.Combine(root,"hak.db");
  AssertSeparateRestoreSource(source,target);
  using(var processLock=new FileStream(RestorePreparationLockPath(root),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None))
  // Deny writes and replacement of either file until the prepared journal is
  // published. In particular, a live SQLite writer must close the DB first.
  using(var targetStream=File.OpenRead(target))
  using(var sourceStream=File.OpenRead(source)){
   var id=ReadRestoreTargetIdentity(target);
   var digest=CheckRotationProof(source,id);
   VerifyRestoreManifest(source,CurrentBackupIdentity(root,id)); // Manifest V2: sai sản phẩm, MST, schema, checksum hoặc databaseId thì dừng trước khi tạo bản tạm
   var targetDigest=HashSqliteStream(targetStream);
   var stagingRoot=Path.Combine(root,"restore-staging");
   Directory.CreateDirectory(stagingRoot);
   if((File.GetAttributes(stagingRoot)&FileAttributes.ReparsePoint)!=0)
    throw new IOException("Invalid restore staging directory.");
   var operation=Guid.NewGuid().ToString("N");
   var stage=Path.Combine(stagingRoot,operation+".part");
   var ready=Path.Combine(stagingRoot,operation);
   Directory.CreateDirectory(stage);
   try{
    var stagedFile=Path.Combine(stage,"snapshot.db");
    using(var output=new FileStream(stagedFile,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
     sourceStream.CopyTo(output);
     output.Flush(true);
    }
    using(var staged=File.OpenRead(stagedFile)){
     if(staged.Length!=sourceStream.Length||HashSqliteStream(staged)!=digest)
      throw new InvalidDataException("Staged SQLite snapshot does not match source proof.");
     HakDb.InspectSnapshot(stagedFile,id);
    }
    if(ReadRestoreTargetIdentity(target)!=id||CheckRotationProof(source,id)!=digest)
     throw new InvalidDataException("SQLite restore source or target changed during preparation.");
    var journal=new{version=1,productId="com.hakgroup.xuathang",phase="prepared",operation,databaseId=id,
     schemaVersion=HakDb.Latest,source,sha256=digest,size=sourceStream.Length,targetSha256=targetDigest,
     targetSize=targetStream.Length,createdAt=DateTime.UtcNow.ToString("o")};
    var raw=Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(journal));
    var sealedJournal=ProtectedData.Protect(raw,RestorePreparationEntropy(stagingRoot,operation),DataProtectionScope.CurrentUser);
    using(var stream=new FileStream(Path.Combine(stage,"restore.journal"),FileMode.CreateNew,FileAccess.Write,FileShare.None)){
     stream.Write(sealedJournal,0,sealedJournal.Length);
     stream.Flush(true);
    }
    Directory.Move(stage,ready);
    return operation;
   }finally{try{if(Directory.Exists(stage)){
    File.Delete(Path.Combine(stage,"snapshot.db"));File.Delete(Path.Combine(stage,"restore.journal"));
    Directory.Delete(stage);
   }}catch{}}
  }
 }
 // Re-open a published preparation under the same exclusive operation lock.
 // Verification never confers permission to replace the current database.
 static string VerifyPreparedSqliteRestore(string dataDir,string operation){
  Guid parsed;
  if(!Guid.TryParseExact(operation,"N",out parsed)||operation!=parsed.ToString("N"))
   throw new HakDbException("bad-request","Mã chuẩn bị khôi phục không hợp lệ.");
  var root=Path.GetFullPath(dataDir);
  var staging=Path.Combine(root,"restore-staging");
  var ready=Path.Combine(staging,operation);
  var target=Path.Combine(root,"hak.db");
  using(var processLock=new FileStream(RestorePreparationLockPath(root),FileMode.Open,FileAccess.ReadWrite,FileShare.None)){
   var staged=Path.Combine(ready,"snapshot.db");
   var journal=Path.Combine(ready,"restore.journal");
   foreach(var path in new[]{staging,ready,staged,journal,target})
    if((File.GetAttributes(path)&FileAttributes.ReparsePoint)!=0)
     throw new InvalidDataException("Restore preparation path must not be a reparse point.");
   using(var journalStream=File.OpenRead(journal))
   using(var snapshotStream=File.OpenRead(staged))
   using(var targetStream=File.OpenRead(target)){
    if(journalStream.Length<1||journalStream.Length>65536)throw new InvalidDataException("Invalid restore journal size.");
    byte[] bytes;
    using(var reader=new BinaryReader(journalStream,Encoding.UTF8,true))bytes=reader.ReadBytes((int)journalStream.Length);
    var plain=ProtectedData.Unprotect(bytes,RestorePreparationEntropy(staging,operation),DataProtectionScope.CurrentUser);
    try{
     var entry=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(plain));
     if(entry==null||!Object.Equals(Get(entry,"version",null),1)||
        !Object.Equals(Get(entry,"productId",null),"com.hakgroup.xuathang")||
        !Object.Equals(Get(entry,"phase",null),"prepared")||
        !Object.Equals(Get(entry,"operation",null),operation)||
        !Object.Equals(Get(entry,"schemaVersion",null),HakDb.Latest)||
        !Object.Equals(Get(entry,"sha256",null),HashSqliteStream(snapshotStream))||
        !Object.Equals(Get(entry,"targetSha256",null),HashSqliteStream(targetStream))||
        Convert.ToInt64(Get(entry,"size",0))!=snapshotStream.Length||
        Convert.ToInt64(Get(entry,"targetSize",0))!=targetStream.Length)
      throw new InvalidDataException("Prepared snapshot or target has changed.");
     var id=ReadRestoreTargetIdentity(target);
     if(!Object.Equals(Get(entry,"databaseId",null),id))
      throw new InvalidDataException("Prepared target identity has changed.");
     HakDb.InspectSnapshot(staged,id,true);
     return id;
    }finally{Array.Clear(plain,0,plain.Length);}
   }
  }
 }
 static int RunVerifyPreparedSqliteRestore(string operation){
  if(InstallAdminAuth.RunInteractive(DataDir,false)!=0)return 2;
  try{
   VerifyPreparedSqliteRestore(DataDir,operation);
   Console.WriteLine("Đã kiểm tra lại bản chuẩn bị khôi phục. Cơ sở dữ liệu đang dùng chưa thay đổi.");
   return 0;
  }catch(Exception){
   Console.Error.WriteLine("Không xác minh được bản chuẩn bị hoặc cơ sở dữ liệu đích đã thay đổi.");
   return 1;
  }
 }

 // ---- Cutover, post-check, rollback and recovery of an interrupted restore ----
 // Phases (sealed journal, replaced atomically): prepared -> cutover -> committed | rolled-back.
 // The commit point is the atomic replacement of the journal with phase "committed".
 // Until then the original database is kept as hak.db.rollback-<operation> and a crash
 // or failure restores it. Data is never deleted: a rejected restored copy and the
 // pre-restore database stay under restore-staging/<operation> for manual inspection.
 internal static string RestoreFault; // test-only fault point; always null in production
 sealed class RestoreCrash:Exception{public RestoreCrash(string point):base("Injected restore crash: "+point){}}
 static void RestorePoint(string point){
  if(RestoreFault==null)return;
  if(RestoreFault==point)throw new IOException("Injected restore fault: "+point);
  if(RestoreFault=="crash-"+point)throw new RestoreCrash(point); // simulates process death: no rollback runs
 }
 static string RestoreRollbackPath(string root,string operation){return Path.Combine(root,"hak.db.rollback-"+operation);}
 static string RestoreOperationId(string operation){
  Guid parsed;
  if(!Guid.TryParseExact(operation,"N",out parsed)||operation!=parsed.ToString("N"))
   throw new HakDbException("bad-request","Mã chuẩn bị khôi phục không hợp lệ.");
  return operation;
 }
 static string HashRestoreFile(string path,bool exclusive){
  using(var stream=new FileStream(path,FileMode.Open,FileAccess.Read,exclusive?FileShare.None:FileShare.Read))
   return HashSqliteStream(stream);
 }
 static Dictionary<string,object> ReadRestoreJournalEntry(string staging,string ready,string operation){
  var path=Path.Combine(ready,"restore.journal");
  var info=new FileInfo(path);
  if(!info.Exists||info.Length<1||info.Length>65536||(info.Attributes&FileAttributes.ReparsePoint)!=0)
   throw new InvalidDataException("Invalid restore journal.");
  var plain=ProtectedData.Unprotect(File.ReadAllBytes(path),RestorePreparationEntropy(staging,operation),DataProtectionScope.CurrentUser);
  try{
   var entry=new JavaScriptSerializer().Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(plain));
   if(entry==null||!Object.Equals(Get(entry,"version",null),1)||
      !Object.Equals(Get(entry,"productId",null),"com.hakgroup.xuathang")||
      !Object.Equals(Get(entry,"operation",null),operation))
    throw new InvalidDataException("Invalid restore journal.");
   return entry;
  }finally{Array.Clear(plain,0,plain.Length);}
 }
 static void WriteRestoreJournalEntry(string staging,string ready,string operation,Dictionary<string,object> entry,string phase){
  entry["phase"]=phase;
  entry["updatedAt"]=DateTime.UtcNow.ToString("o");
  var raw=Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(entry));
  var sealedJournal=ProtectedData.Protect(raw,RestorePreparationEntropy(staging,operation),DataProtectionScope.CurrentUser);
  var path=Path.Combine(ready,"restore.journal");
  var temp=path+".new";
  using(var stream=new FileStream(temp,FileMode.Create,FileAccess.Write,FileShare.None)){
   stream.Write(sealedJournal,0,sealedJournal.Length);
   stream.Flush(true);
  }
  File.Replace(temp,path,null); // atomic: the journal is never absent or half-written
 }
 static bool RestoreHasSidecars(string target){
  return new[]{"-wal","-shm","-journal"}.Any(sfx=>File.Exists(target+sfx));
 }
 // Checks the database now in place against the journal and keeps the original proven intact.
 static void PostcheckSqliteRestore(string target,string rollback,string databaseId,Dictionary<string,object> entry){
  if(!Object.Equals(Get(entry,"sha256",null),HashRestoreFile(target,true)))
   throw new InvalidDataException("Restored database does not match the prepared snapshot.");
  if(!Object.Equals(Get(entry,"targetSha256",null),HashRestoreFile(rollback,true)))
   throw new InvalidDataException("Preserved original database changed during cutover.");
  if(RestoreHasSidecars(target))throw new InvalidDataException("Restored database has unexpected SQLite sidecar files.");
  HakDb.InspectSnapshot(target,databaseId,true);
  if(ReadRestoreTargetIdentity(target)!=databaseId)throw new InvalidDataException("Restored database identity changed.");
 }
 // Replace the live database with a prepared snapshot. The application must be closed.
 static string ApplyPreparedSqliteRestore(string dataDir,string operation){
  RestoreOperationId(operation);
  var databaseId=VerifyPreparedSqliteRestore(dataDir,operation);
  var root=Path.GetFullPath(dataDir);
  var staging=Path.Combine(root,"restore-staging");
  var ready=Path.Combine(staging,operation);
  var target=Path.Combine(root,"hak.db");
  var staged=Path.Combine(ready,"snapshot.db");
  var rollback=RestoreRollbackPath(root,operation);
  using(var processLock=new FileStream(RestorePreparationLockPath(root),FileMode.Open,FileAccess.ReadWrite,FileShare.None)){
   var entry=ReadRestoreJournalEntry(staging,ready,operation);
   if(!Object.Equals(Get(entry,"phase",null),"prepared"))
    throw new InvalidDataException("Restore operation is not in the prepared phase.");
   // Exclusive reads fail while any process still holds the database open.
   if(!Object.Equals(Get(entry,"sha256",null),HashRestoreFile(staged,true))||
      !Object.Equals(Get(entry,"targetSha256",null),HashRestoreFile(target,true)))
    throw new InvalidDataException("Prepared snapshot or target has changed.");
   if(RestoreHasSidecars(target)||File.Exists(rollback))
    throw new HakDbException("io","Cơ sở dữ liệu đang được dùng hoặc còn tệp tạm của lần khôi phục trước.");
   entry["rollback"]=rollback;
   WriteRestoreJournalEntry(staging,ready,operation,entry,"cutover");
   try{
    RestorePoint("after-cutover-journal");
    File.Move(target,rollback);
    RestorePoint("after-target-moved");
    File.Move(staged,target);
    RestorePoint("after-staged-moved");
    if(RestoreFault=="corrupt-after-swap")File.AppendAllText(target,"x");
    PostcheckSqliteRestore(target,rollback,databaseId,entry);
    RestorePoint("after-postcheck");
    WriteRestoreJournalEntry(staging,ready,operation,entry,"committed"); // commit point
   }catch(RestoreCrash){throw;}
   catch(Exception failure){
    try{RollbackSqliteRestore(root,operation);}
    catch(Exception inner){throw new InvalidDataException("Restore failed and the original database needs manual recovery.",new AggregateException(failure,inner));}
    throw;
   }
   RestorePoint("after-commit");
   FinalizeCommittedSqliteRestore(root,operation);
  }
  return databaseId;
 }
 // Put the original database back. Idempotent; a committed restore is never undone here.
 static void RollbackSqliteRestore(string root,string operation){
  var staging=Path.Combine(root,"restore-staging");
  var ready=Path.Combine(staging,operation);
  var target=Path.Combine(root,"hak.db");
  var rollback=RestoreRollbackPath(root,operation);
  var entry=ReadRestoreJournalEntry(staging,ready,operation);
  var phase=Convert.ToString(Get(entry,"phase",null));
  if(phase=="committed"||phase=="rolled-back")return;
  if(File.Exists(rollback)){
   if(File.Exists(target)){
    var rejected=Path.Combine(ready,"rejected.db");
    if(File.Exists(rejected))rejected=Path.Combine(ready,"rejected-"+Guid.NewGuid().ToString("N")+".db");
    File.Move(target,rejected); // keep the restored copy for inspection
   }
   File.Move(rollback,target);
  }
  if(!File.Exists(target)||!Object.Equals(Get(entry,"targetSha256",null),HashRestoreFile(target,true)))
   throw new InvalidDataException("Original database could not be verified after rollback.");
  WriteRestoreJournalEntry(staging,ready,operation,entry,"rolled-back");
 }
 // After the commit point only cleanup remains. The pre-restore database is kept, not deleted.
 static void FinalizeCommittedSqliteRestore(string root,string operation){
  var ready=Path.Combine(Path.Combine(root,"restore-staging"),operation);
  var rollback=RestoreRollbackPath(root,operation);
  try{
   if(File.Exists(rollback)){
    var previous=Path.Combine(ready,"previous-database.db");
    if(!File.Exists(previous))File.Move(rollback,previous);
   }
  }catch(IOException){/* retried by the next recovery pass */}
 }
 // Run before the database is opened. Rolls back an interrupted cutover, finishes a committed one.
 // Throws when a journal cannot be trusted: the database must not be served in that state.
 static List<string> RecoverInterruptedSqliteRestores(string dataDir){
  var done=new List<string>();
  var root=Path.GetFullPath(dataDir);
  var staging=Path.Combine(root,"restore-staging");
  if(!Directory.Exists(staging))return done;
  if((File.GetAttributes(staging)&FileAttributes.ReparsePoint)!=0)throw new IOException("Invalid restore staging directory.");
  FileStream processLock;
  try{processLock=new FileStream(RestorePreparationLockPath(root),FileMode.OpenOrCreate,FileAccess.ReadWrite,FileShare.None);}
  catch(IOException){return done;} // another process owns a restore operation
  using(processLock){
   foreach(var dir in Directory.GetDirectories(staging)){
    var operation=Path.GetFileName(dir);
    Guid parsed;
    if(!Guid.TryParseExact(operation,"N",out parsed)||operation!=parsed.ToString("N"))continue;
    if(!File.Exists(Path.Combine(dir,"restore.journal")))continue;
    var phase=Convert.ToString(Get(ReadRestoreJournalEntry(staging,dir,operation),"phase",null));
    if(phase=="cutover"){RollbackSqliteRestore(root,operation);done.Add(operation+":rolled-back");}
    else if(phase=="committed"&&File.Exists(RestoreRollbackPath(root,operation))){FinalizeCommittedSqliteRestore(root,operation);done.Add(operation+":finalized");}
   }
  }
  return done;
 }
// QA only: provisions synthetic accounts in an EMPTY directory under the OS temp folder. Never touches real data.
 /* Kiểm kê owner CHỈ ĐỌC: không mở tệp gốc để ghi; sao chép sang thư mục tạm, áp dụng backfill trên BẢN SAO rồi in số lượng (không nội dung). */
 static int RunOwnershipInventory(string dbCopy){
  string tmp=null;
  try{
   var src=Path.GetFullPath(dbCopy);
   if(!File.Exists(src)){Console.Error.WriteLine("Không thấy tệp cơ sở dữ liệu.");return 2;}
   tmp=Path.Combine(Path.GetTempPath(),"hak-inventory-"+Guid.NewGuid().ToString("N"));Directory.CreateDirectory(tmp);
   var work=Path.Combine(tmp,"hak.db");File.Copy(src,work);foreach(var sfx in new[]{"-wal","-shm"})if(File.Exists(src+sfx))File.Copy(src+sfx,work+sfx); /* bản sao gồm cả nhật ký WAL chưa gộp */
   string schema;using(var rs=Assembly.GetExecutingAssembly().GetManifestResourceStream("hak.schema.v1.sql"))using(var rd=new StreamReader(rs,Encoding.UTF8))schema=rd.ReadToEnd();
   using(var db=HakDb.Open(work,schema,null)){
    if(db.Meta("active_backend")==null)db.SetMeta("active_backend","sqlite");
    db.OwnershipBackfill(Path.Combine(tmp,"backups"));
    Console.WriteLine(Json.Serialize(db.OwnershipCounts()));
   }
   return 0;
  }catch(Exception e){Console.Error.WriteLine("Kiểm kê lỗi: "+e.Message);return 1;}
  finally{try{if(tmp!=null)Directory.Delete(tmp,true);}catch{}}
 }
#if HAK_QA_BUILD
 static int RunProvisionNativeFixture(string dir){
  if(Environment.GetEnvironmentVariable("HAK_NATIVE_TEST_FIXTURE")!="1")return 2;
  try{
   var full=Path.GetFullPath(dir);
   var temp=Path.GetFullPath(Path.GetTempPath()).TrimEnd('\\')+"\\";
   if(!full.StartsWith(temp,StringComparison.OrdinalIgnoreCase)||!Path.GetFileName(full).StartsWith("hak-native-fx-",StringComparison.Ordinal))return 2;
   if(File.Exists(Path.Combine(full,"native-credentials.bin")))return 2; // refuse to overwrite an existing native store
   Directory.CreateDirectory(full);
   const string secret="synthetic-fixture-secret-1",salt="fixture-salt-hak-1";
   string hash;
   using(var kdf=new Rfc2898DeriveBytes(secret,Encoding.UTF8.GetBytes(salt),210000,HashAlgorithmName.SHA256))hash=PasswordHex(kdf.GetBytes(32));
   Func<string,string,string[],NativeAccount> make=(name,role,companies)=>new NativeAccount{Id="fx-"+name,Username=name,Role=role,Salt=salt,Hash=hash,Alg="p2",Iter=210000,Companies=new List<string>(companies)};
   var users=new List<NativeAccount>{make("qa_install","admin",new[]{"hak","dh"}),make("qa_admin","admin",new[]{"hak","dh"}),make("qa_viewer","view",Environment.GetEnvironmentVariable("HAK_FIXTURE_VIEW_DH")=="1"?new[]{"hak","dh"}:new[]{"hak"}),make("qa_entry","entry",new[]{"dh"})};
   if(Environment.GetEnvironmentVariable("HAK_FIXTURE_COMPANIES3")=="1"){ /* kiểm thử đa công ty: ba công ty, quản trị chính và quản trị phụ cả ba, người nhập liệu mỗi công ty */
    users=new List<NativeAccount>{make("qa_install","admin",new[]{"hak","dh","qn"}),make("qa_admin","admin",new[]{"hak","dh","qn"}),make("qa_a","entry",new[]{"hak"}),make("qa_b","entry",new[]{"dh"}),make("qa_c","entry",new[]{"qn"}),make("qa_viewer","view",new[]{"hak"}),make("qa_entry","entry",new[]{"dh"})};
   }
   var file=Path.Combine(full,"native-credentials.bin");
   CreateCredentialStore(file,new CredentialSnapshot{Version=1,PrimaryId="fx-qa_install",Users=users});
   new PersistentLoginThrottle(file+".lockout").Enroll();
   return 0;
  }catch(Exception){return 1;}
 }
#endif
 // Self-test of the native HAK V4 verifier against vectors made with a throw-away TEST issuer key (tools/gen-license-vectors.cjs).
 static int LicenseV4SelfTest(string file){
  var serializer=new JavaScriptSerializer();serializer.MaxJsonLength=Int32.MaxValue;
  var doc=serializer.Deserialize<Dictionary<string,object>>(File.ReadAllText(file,Encoding.UTF8));
  long now=Convert.ToInt64(doc["now"]);
  var cases=(System.Collections.IList)doc["cases"];
  int bad=0,passed=0;
  foreach(Dictionary<string,object> c in cases){
   string name=(string)c["name"];
   var r=LicenseV4.Open((string)c["pub"],(string)c["wire"],(string)c["code"],(string)c["setup"],(string)c["x"],(string)c["d"],now,c["expectedMachine"] as string,c["expectedTax"] as string);
   bool expectOk=(bool)c["ok"];
   bool good=expectOk?(r.Reason.Length==0&&String.Equals(r.Tax,(string)c["tax"],StringComparison.Ordinal)&&(c["expiresAt"]==null||r.ExpiresAt==Convert.ToInt64(c["expiresAt"]))):r.Reason.Length>0;
   Console.WriteLine((good?"ĐẠT: ":"LỖI: ")+name+(r.Reason.Length>0?" -> "+r.Reason:""));
   if(good)passed++;else bad++;
  }
  Console.WriteLine("Vector giấy phép V4: "+passed+" đạt, "+bad+" lỗi");
  return bad==0&&passed==cases.Count&&cases.Count>=20?0:1;
 }
 // Registry rules: binding, renewal, monotonic issue date, installation binding, expiry and clock-rollback states.
 static bool LicenseRegistrySelfTest(){
  string dir=Path.Combine(Path.GetTempPath(),"hak-licreg-"+Guid.NewGuid().ToString("N"));
  Directory.CreateDirectory(dir);
  try{
   var registry=new NativeLicenseRegistry(Path.Combine(dir,"native-licenses.bin"));
   if(registry.Load()!=null)return false;
   if(NativeLicenseRegistry.EvaluateState(null,"hak",100)!="none")return false;
   Func<string,long,long,string,LicenseResult> grant=(tax,issued,expires,machine)=>new LicenseResult{Tax=tax,Name="Công ty "+tax,Machine=machine,IssuedAt=issued,ExpiresAt=expires,WireHash="h"};
   LicenseState saved;
   if(registry.Register(grant("0401447476",1000,5000,"M1"),"hak",2000,out saved).Length!=0)return false;
   if(registry.Load().InstallationId!="M1")return false;
   if(registry.Register(grant("0401447477",1000,5000,"M2"),"dh",2000,out saved).Length==0)return false; // another installation
   if(registry.Register(grant("0401447477",1000,5000,"M1"),"hak",2000,out saved).Length==0)return false; // company already bound to another MST
   if(registry.Register(grant("0401447476",1000,5000,"M1"),"dh",2000,out saved).Length==0)return false; // MST already bound to another company
   if(registry.Register(grant("0401447477",1000,9000,"M1"),"dh",2500,out saved).Length!=0)return false;
   if(registry.Register(grant("0401447477",900,9999,"M1"),"dh",2600,out saved).Length==0)return false; // older licence cannot replace a newer one
   if(registry.Register(grant("0401447477",1500,12000,"M1"),"dh",2700,out saved).Length!=0)return false; // renewal
   var state=registry.Load();
   if(state.Entries.Count!=2||state.Entries.First(e=>e.CompanyId=="dh").ExpiresAt!=12000)return false;
   if(registry.StateOf(state,"hak",3000)!="ok"||state.LastSeen!=3000)return false;
   if(registry.Load().LastSeen!=3000)return false; // forward progress is written durably at the checkpoint interval
   if(registry.StateOf(state,"hak",5000)!="expired"||state.LastSeen!=5000)return false;
   if(registry.Load().LastSeen!=5000)return false; // expired status still advances the durable anti-rollback clock
   if(NativeLicenseRegistry.EvaluateState(state,"qn",5000)!="unlicensed")return false;
   if(NativeLicenseRegistry.EvaluateState(state,"hak",4700)!="ok"||NativeLicenseRegistry.EvaluateState(state,"hak",4699)!="clock")return false; // 300s tolerance, then fail closed
   File.WriteAllBytes(registry.Path,new byte[]{1,2,3,4});
   try{registry.Load();return false;}catch(CryptographicException){}catch(InvalidDataException){}
   return true;
  }finally{try{Directory.Delete(dir,true);}catch(IOException){}}
 }
 static int RunApplyPreparedSqliteRestore(string operation){
  if(InstallAdminAuth.RunInteractive(DataDir,false)!=0)return 2;
  try{
   ApplyPreparedSqliteRestore(DataDir,operation);
   Console.WriteLine("Đã chuyển sang bản phục hồi và kiểm tra sau chuyển. Cơ sở dữ liệu cũ được giữ trong thư mục restore-staging.");
   return 0;
  }catch(Exception){
   Console.Error.WriteLine("Không phục hồi được. Cơ sở dữ liệu cũ được giữ nguyên hoặc đã hoàn nguyên; hãy đóng mọi cửa sổ HAK rồi thử lại.");
   return 1;
  }
 }
 static int RunRecoverSqliteRestore(){
  try{
   var done=RecoverInterruptedSqliteRestores(DataDir);
   Console.WriteLine(done.Count==0?"Không có lần phục hồi nào bị gián đoạn.":"Đã xử lý "+done.Count+" lần phục hồi bị gián đoạn.");
   return 0;
  }catch(Exception){
   Console.Error.WriteLine("Có lần phục hồi bị gián đoạn không xác minh được. Dữ liệu được giữ nguyên, cần kiểm tra thủ công.");
   return 1;
  }
 }
 static int RunSqliteRestorePreflight(string snapshot){
  if(InstallAdminAuth.RunInteractive(DataDir,false)!=0)return 2;
  try{
   PreflightSqliteRestore(DataDir,snapshot);
   Console.WriteLine("Đã xác minh bản sao SQLite và cơ sở dữ liệu đích. Dữ liệu chưa thay đổi.");
   return 0;
  }catch(Exception){
   Console.Error.WriteLine("Không xác minh được bản sao hoặc cơ sở dữ liệu đích. Hãy đóng app và chọn bản sao do bản cài này quản lý.");
   return 1;
  }
 }
 static int RunSqliteRestorePreparation(string snapshot){
  if(InstallAdminAuth.RunInteractive(DataDir,false)!=0)return 2;
  try{
   var operation=PrepareSqliteRestore(DataDir,snapshot);
   Console.WriteLine("Đã chuẩn bị bản sao SQLite và ghi nhật ký "+operation+". Cơ sở dữ liệu đang dùng chưa thay đổi.");
   return 0;
  }catch(Exception){
   Console.Error.WriteLine("Không chuẩn bị được bản sao SQLite. Hãy đóng ứng dụng và kiểm tra bản sao, quyền ghi và dung lượng trống.");
   return 1;
  }
 }
 static Dictionary<string,object> BackupToDir(HakDb db,Dictionary<string,object> data,string dir){
  bool badDrive=dir.Length>=2&&dir[1]==':'&&(dir.Length<3||(dir[2]!='\\'&&dir[2]!='/'));
  bool hasDots=false;foreach(var part in dir.Split(new char[]{'\\','/'},StringSplitOptions.RemoveEmptyEntries))if(part=="..")hasDots=true;
  if(dir.IndexOf('\0')>=0||!Path.IsPathRooted(dir)||badDrive||hasDots)throw new HakDbException("bad-request","Thư mục sao lưu không hợp lệ: cần đường dẫn đầy đủ (ví dụ D:\\SaoLuu\\HAK), không chứa \"..\".");
  string root=Path.GetFullPath(dir).TrimEnd(new char[]{'\\','/'});if(root.Length==2&&root[1]==':')root+="\\";
  string given=(string)Get(data,"name","");
  string name=(given!=null&&AutoBackupName.IsMatch(given))?given:"HAK_SQLite_"+DateTime.Now.ToString("yyyyMMdd-HHmmss")+".db";
  string dest=Path.Combine(root,name);
  try{Directory.CreateDirectory(root);string probe=Path.Combine(root,".hak-ghi-"+Guid.NewGuid().ToString("N"));File.WriteAllText(probe,"x");File.Delete(probe);}
  catch(Exception e){throw new HakDbException("io","Không ghi được vào thư mục sao lưu đã chọn ("+FsReason(e)+"). Chọn thư mục khác.");}
  Dictionary<string,object> r;
  try{r=db.Backup(dest);}
  catch(HakDbException e){if(e.Code=="bad-request")throw;throw new HakDbException("io",(e.Message.IndexOf("disk",StringComparison.OrdinalIgnoreCase)>=0||e.Message.IndexOf("full",StringComparison.OrdinalIgnoreCase)>=0)?"Ổ đĩa đầy, không ghi được bản sao lưu. Giải phóng dung lượng hoặc chọn ổ khác.":"Không ghi được bản sao lưu ("+FsReason(e)+").");}
  string integrity="ok";
  try{HakDb.InspectSnapshot(dest,(string)r["databaseId"]);}catch(Exception e){integrity="không mở được: "+HidePaths(e.Message);}
  if(integrity!="ok"){try{File.Delete(dest);}catch{}throw new HakDbException("io","Bản sao lưu vừa ghi không đạt kiểm tra toàn vẹn ("+integrity+"), đã xóa bản đó. Dữ liệu gốc không bị ảnh hưởng.");}
  try{WriteRotationProof(dest,r);}
  catch(Exception){throw new HakDbException("io","Đã giữ lại bản SQLite vừa ghi, nhưng chưa ghi được xác nhận quản lý bản sao. Chưa xoay vòng bản cũ.");}
  string manifestState="none";
  try{var cur=CurrentBackupIdentity(DataDir,(string)r["databaseId"]);if(cur!=null){PersistBackupManifest(dest,cur);manifestState="v2";}}
  catch(Exception){manifestState="skipped";} // thiếu hoặc sai định dạng MST trong sổ giấy phép: bản sao vẫn hợp lệ nhờ xác nhận quản lý bản sao, chỉ chưa có manifest
  var removed=new List<string>();int keep=0;{var keepRaw=Get(data,"keep",null);if(keepRaw is int)keep=(int)keepRaw;else if(keepRaw is long&&(long)keepRaw>=0&&(long)keepRaw<=Int32.MaxValue)keep=(int)(long)keepRaw;} /* cùng luật với Node: chỉ số nguyên ≥ 1; chuỗi hoặc số thập phân bị bỏ qua (không xoay vòng) */
  if(keep>=1){var mine=new List<FileInfo>();foreach(var f in Directory.GetFiles(root)){var n=Path.GetFileName(f);if(AutoBackupName.IsMatch(n)&&!String.Equals(n,Path.GetFileName(dest),StringComparison.OrdinalIgnoreCase)){
    // Retention is lineage-scoped. Unknown, corrupt or foreign snapshots are
    // never deletion candidates just because their names match our pattern.
    try{
     if((File.GetAttributes(f)&FileAttributes.ReparsePoint)!=0)continue;
     CheckRotationProof(f,(string)r["databaseId"]);
     mine.Add(new FileInfo(f));
    }catch(Exception){/* Preserve unverified backups for explicit recovery. */}
   }}
   /* L-25: xoay vòng theo LastWriteTimeUtc (mới nhất giữ lại), không theo tên — đổi đồng hồ / đổi tên tệp không làm xóa nhầm bản mới; trùng giờ thì so tên. */
   mine.Sort(delegate(FileInfo a,FileInfo b){int c=b.LastWriteTimeUtc.CompareTo(a.LastWriteTimeUtc);return c!=0?c:String.CompareOrdinal(b.Name,a.Name);});
   for(int i=Math.Max(0,keep-1);i<mine.Count;i++){try{
    string candidate=mine[i].FullName;
    if((File.GetAttributes(candidate)&FileAttributes.ReparsePoint)!=0)continue;
    CheckRotationProof(candidate,(string)r["databaseId"]);
    File.Delete(candidate);removed.Add(mine[i].Name);
    File.Delete(RotationProofPath(candidate));
    try{File.Delete(candidate+".manifest.json");}catch{}
   }catch{}}}
  var res=new Dictionary<string,object>();foreach(var kv in r)res[kv.Key]=kv.Value;res["integrity"]=integrity;res["manifest"]=manifestState;res["removed"]=removed;res["dir"]=root;res["keep"]=keep;return res;
 }
 [STAThread]static int Main(string[] args){try{
  if(args.Length==2&&args[0]=="--selftest-password")return PasswordSelfTest(args[1]);
  if(args.Length==1&&args[0]=="--selftest-native-boundary")return NativeBoundarySelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-denial-audit")return DenialAuditSelfTest();
  if(args.Length==1&&args[0]=="--selftest-download-paths")return DownloadPathsSelfTest();
  if(args.Length==2&&args[0]=="--selftest-atomic-save")return AtomicSaveSelfTest(args[1]);
  if(args.Length==4&&args[0]=="--atomic-save-child")return AtomicSaveChild(args[1],args[2],args[3]);
  if(args.Length==1&&args[0]=="--selftest-login-throttle")return LoginThrottle.SelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-native-accounts")return NativeAccountsSelfTest();
  if(args.Length==1&&args[0]=="--selftest-credential-store")return CredentialStoreSelfTest();
  if(args.Length==1&&args[0]=="--selftest-native-login")return NativeLoginSelfTest();
  if(args.Length==1&&args[0]=="--selftest-retry-after")return LoginRetryHeaderSelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-native-account-routes")return NativeAccountRoutes.SelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-native-sessions")return NativeSessionRegistry.SelfTest()?0:1;
  if(args.Length==2&&args[0]=="--selftest-native-permissions")return NativePermissionSelfTest(args[1]);
  if(args.Length==1&&args[0]=="--selftest-company-context")return NativeCompanyContext.SelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-persistent-lockout")return PersistentLoginThrottle.SelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-owned-query")return OwnedQuerySelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-ownership-migration")return OwnershipMigrationSelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-token-rotation")return TokenRotationSelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-token-renewal")return TokenRenewalSelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-backup-manifest-restore")return BackupManifestRestoreSelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-sqlite-restore-cutover")return SqliteRestoreCutoverSelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-install-admin")return InstallAdminAuth.SelfTest()?0:1;
  if(args.Length==1&&args[0]=="--setup-install-admin")return InstallAdminAuth.RunInteractive(DataDir,true);
  if(args.Length==1&&args[0]=="--verify-install-admin")return InstallAdminAuth.RunInteractive(DataDir,false);
  if(args.Length==2&&args[0]=="--preflight-sqlite-restore")return RunSqliteRestorePreflight(args[1]);
  if(args.Length==2&&args[0]=="--prepare-sqlite-restore")return RunSqliteRestorePreparation(args[1]);
  if(args.Length==2&&args[0]=="--verify-prepared-sqlite-restore")return RunVerifyPreparedSqliteRestore(args[1]);
  if(args.Length==2&&args[0]=="--selftest-license-v4")return LicenseV4SelfTest(args[1]);
  if(args.Length==1&&args[0]=="--selftest-license-registry")return LicenseRegistrySelfTest()?0:1;
#if HAK_QA_BUILD
  if(args.Length==2&&args[0]=="--provision-native-fixture")return RunProvisionNativeFixture(args[1]);
#endif
  if(args.Length==2&&args[0]=="--ownership-inventory")return RunOwnershipInventory(args[1]);
  if(args.Length==2&&args[0]=="--apply-sqlite-restore")return RunApplyPreparedSqliteRestore(args[1]);
  if(args.Length==1&&args[0]=="--recover-sqlite-restore")return RunRecoverSqliteRestore();
  if(args.Length==1&&args[0]=="--setup-login")return InstallLogin.Configure(Root);
  if(args.Length>0&&args[0]=="--status"){Console.WriteLine(Json.Serialize(Status()));return 0;}
  if(args.Length>=3&&args[0]=="--ocr"){var result=Read(ParseFile(args[1]),args.Length>3?Int32.Parse(args[3]):1,args.Length>4?Int32.Parse(args[4]):0,"",args.Length>5?args[5]:"document").GetAwaiter().GetResult();File.WriteAllText(args[2],Json.Serialize(result),new UTF8Encoding(false));return 0;}
  if(args.Length>0&&args[0]=="--serve"){Serve();return 0;}
  // Nhiều cửa sổ dùng máy chủ đang chạy; trình mở app không đọc lại hoặc thay đổi mã. Máy chủ còn dưới 2 giờ mã thì được thay bằng máy chủ mới (mã mới).
  using(var launch=new Mutex(false,"Local\\HAK.Launch.31879")){
   try{if(!launch.WaitOne(15000))return 1;}catch(AbandonedMutexException){/* mutex đã thuộc phiên này */}
   try{
    if(ServerListening())RetireExpiringServer();
    if(!ServerListening()){
     using(var server=Process.Start(new ProcessStartInfo(Process.GetCurrentProcess().MainModule.FileName,"--serve"){UseShellExecute=false,CreateNoWindow=true,WindowStyle=ProcessWindowStyle.Hidden})){
      bool up=false;
      for(int w=0;w<60;w++){
       if(ServerListening()){up=true;break;}
       if(server.HasExited)break;
       Thread.Sleep(100);
      }
      if(!up){Console.Error.WriteLine("Không khởi động được HAKDocs. Hãy mở lại ứng dụng bằng lối tắt HAK.");return 1;}
     }
    }
   }finally{launch.ReleaseMutex();}
  }
  Process.Start(new ProcessStartInfo(Path.Combine(Root,"index.html")){UseShellExecute=true});return 0;
 }catch(Exception e){if(args.Length>=3&&args[0]=="--ocr")try{File.WriteAllText(args[2],Json.Serialize(new{error=e.ToString()}),new UTF8Encoding(false));}catch{}Console.Error.WriteLine(e.ToString());return 1;}}
}

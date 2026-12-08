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
 static byte[] SyntheticOutput(string ext,int size,byte seed){
  var b=new byte[size];for(int i=0;i<size;i++)b[i]=(byte)((i*31+seed)&0xFF);
  if(ext==".pdf"){var head=Encoding.ASCII.GetBytes("%PDF-1.4\n");Array.Copy(head,b,head.Length);var tail=Encoding.ASCII.GetBytes("\n%%EOF\n");Array.Copy(tail,0,b,size-tail.Length,tail.Length);}
  else{b[0]=0x50;b[1]=0x4B;b[2]=3;b[3]=4;b[size-22]=0x50;b[size-21]=0x4B;b[size-20]=5;b[size-19]=6;}
  return b;
 }

 static bool NativeBoundarySelfTest(){
  var entry=new DbSession{Role="entry",Scope=new List<string>{"A"}};
  var admin=new DbSession{Role="admin",Scope=new List<string>{"A"}};
  var primary=new DbSession{Role="admin",Full=true};
  if(CanConfigureSync(entry)||CanConfigureSync(admin)||!CanConfigureSync(primary))return false;
  if(BootstrapKey("hak.backup.last",true)||BootstrapKey("hak.gsync.v2",false)||!BootstrapKey("hak.theme",true))return false;
  if(HostOk(null)||HostOk("")||HostOk("example.invalid")||!HostOk("127.0.0.1:"+Port))return false;
  foreach(var prefix in AdminKvPrefixes)if(!AdminOnlyKv(prefix+"test"))return false;
  return !AdminOnlyKv("hak.auth.lastco")&&!AdminOnlyKv("hak.theme");
 }
 static int DenialAuditSelfTest(){
  bool ok=true;Func<string,bool,bool> check=(msg,pass)=>{Console.WriteLine((pass?"OK: ":"FAIL: ")+msg);if(!pass)ok=false;return pass;};
  string tmp=Path.Combine(Path.GetTempPath(),"hak-denial-"+Guid.NewGuid().ToString("N"));
  try{
   Directory.CreateDirectory(tmp);
   string schema;using(var rs=Assembly.GetExecutingAssembly().GetManifestResourceStream("hak.schema.v1.sql"))using(var rd=new StreamReader(rs,Encoding.UTF8))schema=rd.ReadToEnd();
   long t=1700000000000L;DenialAudit.Clock=delegate(){return t;};DenialAudit.Reset();
   using(var db=HakDb.Open(Path.Combine(tmp,"hak.db"),schema,null)){
    Func<long> count=()=>Convert.ToInt64(db.SqlRows("SELECT COUNT(*) AS c FROM audit_log WHERE action='PERMISSION_DENIED'",new List<object>())[0]["c"]);
    Func<string>last=()=>Convert.ToString(db.SqlRows("SELECT after AS a FROM audit_log ORDER BY seq DESC LIMIT 1",new List<object>())[0]["a"]);
    if(db.Meta("active_backend")==null)db.SetMeta("active_backend","sqlite");
    bool first=DenialAudit.Record(db,"viewer1","hak","view","biz.write","7");
    if(!first)Console.WriteLine("chẩn đoán: "+DenialAudit.LastErr);
    check("sự kiện hợp lệ được ghi",first&&count()==1);
    var r0=db.SqlRows("SELECT at,actor,company_id,entity,entity_id,before FROM audit_log",new List<object>())[0];
    check("thời điểm do máy chủ đặt, tác nhân/công ty do phiên",Convert.ToInt64(r0["at"])==t&&(string)r0["actor"]=="viewer1"&&(string)r0["company_id"]=="hak"&&(string)r0["entity"]=="auth"&&(r0["entity_id"]==null||r0["entity_id"] is DBNull)&&(r0["before"]==null||r0["before"] is DBNull));
    check("lặp trong 60 giây được gộp (không ghi thêm)",DenialAudit.Record(db,"viewer1","hak","view","biz.write","8")&&DenialAudit.Record(db,"viewer1","hak","view","biz.write","9")&&count()==1);
    check("quyền khác vẫn ghi riêng",DenialAudit.Record(db,"viewer1","hak","view","backup.run","1")&&count()==2);
    t+=61000;
    check("hết cửa sổ: ghi dòng mới kèm số đếm lặp",DenialAudit.Record(db,"viewer1","hak","view","biz.write","10")&&count()==3&&last().Contains("repeats=2"));
    check("mã quyền ngoài danh sách đóng bị thay bằng unknown",DenialAudit.Record(db,"viewer1","hak","view","<script>"+new string('x',5000),"1")&&last().StartsWith("perm=unknown;")&&last().Length<80);
    check("vai trò lạ bị chuẩn hóa",DenialAudit.Record(db,"viewer2","hak","superuser","biz.write","")&&last().Contains("role=unknown"));
    DenialAudit.Reset();
    long before=count();
    var fp=new[]{"report.read","biz.write","backup.run","config.paths","data.restore","period.close","license.update","templates.manage","users.manage","auth.mode","company.add"};
    for(int i=0;i<250;i++){t+=13000;DenialAudit.Record(db,"flood","hak","view",fp[i%fp.Length],"");} // 250 × 13 giây ≈ 54 phút: vẫn trong 1 giờ, mỗi quyền lặp sau >60 giây
    long added=count()-before;
    check("tối đa 120 dòng/giờ/người dùng (thêm "+added+" trong 250 lần báo)",added==120);
    check("người dùng khác không bị ảnh hưởng bởi giới hạn",DenialAudit.Record(db,"other","hak","view","biz.write","")&&last().Contains("role=view"));
    check("seq không phải số bị bỏ",DenialAudit.SeqOf("seq=abc; x")==""&&DenialAudit.SeqOf("seq=1234567890123")=="123456789");
    var appendRow=new Dictionary<string,object>{{"at",t},{"actor","client-value"},{"company_id","dh"},{"action","selftest-append"},{"entity","auth"}};
    var appendOps=new object[]{new Dictionary<string,object>{{"op","append"},{"table","audit_log"},{"row",appendRow}}};
    var session=new DbSession{User="entry1",Role="entry",Scope=new List<string>{"hak"}};
    BindAuditActor(appendOps,session);
    db.Tx(appendOps,session.Scope);
    var saved=db.SqlRows("SELECT actor,company_id FROM audit_log WHERE action='selftest-append'",new List<object>())[0];
    check("append lấy tác nhân và công ty từ phiên",(string)saved["actor"]=="entry1"&&(string)saved["company_id"]=="hak");
   }
   DenialAudit.Reset();
   check("không có cơ sở dữ liệu: trả false, không ném (thao tác vẫn bị từ chối ở nơi gọi)",!DenialAudit.Record(null,"u","hak","view","biz.write","1"));
   using(var db2=HakDb.Open(Path.Combine(tmp,"rb.db"),schema,null)){
    if(db2.Meta("active_backend")==null)db2.SetMeta("active_backend","sqlite");
    DenialAudit.Reset();t+=1000000;
    bool bad=DenialAudit.Record(db2,"rbuser","hak","view","biz.write","1",true); // ép lỗi ghi
    bool good=DenialAudit.Record(db2,"rbuser","hak","view","biz.write","2");
    check("lỗi ghi trả lại suất: sự kiện kế tiếp vẫn được ghi",!bad&&good&&Convert.ToInt64(db2.SqlRows("SELECT COUNT(*) AS c FROM audit_log WHERE actor='rbuser'",new List<object>())[0]["c"])==1);
   }
  }catch(Exception e){Console.WriteLine("FAIL: ngoại lệ "+e.GetType().Name+": "+e.Message);ok=false;}
  finally{DenialAudit.Clock=delegate(){return DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();};try{Directory.Delete(tmp,true);}catch(Exception){}}
  Console.WriteLine(ok?"DenialAudit selftest: PASS":"DenialAudit selftest: FAIL");
  return ok?0:1;
 }
 static int AtomicSaveChild(string target,string source,string stage){
  SaveFault=stage=="none"?null:stage;
  try{AtomicWriteFile(target,File.ReadAllBytes(source));}catch(IOException e){Console.Error.WriteLine("IO: "+e.GetType().Name);return 3;}catch(UnauthorizedAccessException){Console.Error.WriteLine("IO: bị khóa/không đủ quyền");return 3;}
  return 0;
 }
 static int AtomicSaveSelfTest(string work){
  bool ok=true;Func<string,bool,bool> check=(msg,pass)=>{Console.WriteLine((pass?"OK: ":"FAIL: ")+msg);if(!pass)ok=false;return pass;};
  try{
   if(Directory.Exists(work))Directory.Delete(work,true);Directory.CreateDirectory(work);
   var exe=Assembly.GetExecutingAssembly().Location;
   foreach(var ext in new[]{".docx",".pdf"}){
    var prev=SyntheticOutput(ext,9000,1);var next=SyntheticOutput(ext,12000,2);
    var src=Path.Combine(work,"input"+ext);File.WriteAllBytes(src,next);var srcHash=Sha256Hex(next);
    foreach(var withPrev in new[]{true,false})
     foreach(var stage in new[]{"before-create","after-temp-create","mid-write","before-replace","after-replace"}){
      var tag=ext+" "+(withPrev?"ghi đè bản cũ":"tệp mới")+" dừng tại "+stage;
      var target=Path.Combine(work,"BKLS_"+stage+(withPrev?"_old":"_new")+ext);
      if(withPrev)AtomicWriteFile(target,prev);
      var psi=new ProcessStartInfo(exe,"--atomic-save-child \""+target+"\" \""+src+"\" "+stage){UseShellExecute=false,CreateNoWindow=true};
      using(var pr=Process.Start(psi)){if(!pr.WaitForExit(30000)){try{pr.Kill();}catch(Exception){}}check(tag+": tiến trình bị dừng (mã thoát khác 0)",pr.ExitCode!=0);}
      bool exists=File.Exists(target);
      if(stage=="after-replace"){
       var b=exists?File.ReadAllBytes(target):new byte[0];
       check(tag+": tệp đích đã đầy đủ và đúng bản mới",exists&&Sha256Hex(b)==srcHash&&OutputComplete(ext,b));
      }else if(withPrev){
       var b=File.ReadAllBytes(target);
       check(tag+": tệp đích vẫn là bản cũ nguyên vẹn",Sha256Hex(b)==Sha256Hex(prev)&&OutputComplete(ext,b));
      }else check(tag+": chưa có tệp đích dở dang",!exists);
      if(exists&&stage!="after-replace")check(tag+": tệp đích đầy đủ (không bị cắt)",OutputComplete(ext,File.ReadAllBytes(target)));
      // Tệp .part mồ côi (nếu có) không mang tên chứng từ và không đầy đủ → không thể bị nhầm là chứng từ hoàn tất.
      foreach(var part in Directory.GetFiles(work,Path.GetFileName(target)+".*.part"))check(tag+": tệp .part mồ côi không phải chứng từ hoàn tất",!part.EndsWith(ext,StringComparison.OrdinalIgnoreCase));
      // Mở lại ứng dụng và xuất lại: thành công, đúng bản mới, mã băm khớp, đầu vào không đổi, .part mồ côi được dọn.
      var psi2=new ProcessStartInfo(exe,"--atomic-save-child \""+target+"\" \""+src+"\" none"){UseShellExecute=false,CreateNoWindow=true};
      using(var pr2=Process.Start(psi2)){pr2.WaitForExit(30000);check(tag+": xuất lại thành công (mã thoát 0)",pr2.ExitCode==0);}
      var fin=File.ReadAllBytes(target);
      check(tag+": sau xuất lại đúng bản mới, đầy đủ, SHA-256 khớp",Sha256Hex(fin)==srcHash&&OutputComplete(ext,fin));
      check(tag+": dữ liệu đầu vào không đổi (SHA-256)",Sha256Hex(File.ReadAllBytes(src))==srcHash);
      check(tag+": không còn tệp .part mồ côi sau xuất lại",Directory.GetFiles(work,Path.GetFileName(target)+".*.part").Length==0);
     }
   }
   // Lỗi ghi (MÔ PHỎNG lỗi IO như đĩa đầy — chưa phải đĩa đầy thật) và tệp đích đang bị khóa: bản cũ phải còn nguyên, không còn .part.
   foreach(var ext in new[]{".docx",".pdf"}){
    var prev=SyntheticOutput(ext,9000,1);var next=SyntheticOutput(ext,12000,2);
    var src=Path.Combine(work,"io-input"+ext);File.WriteAllBytes(src,next);var nextHash=Sha256Hex(next);
    foreach(var mode in new[]{"io-mid-write","io-before-replace","locked"}){
     var tag=ext+" "+mode;var target=Path.Combine(work,"IO_"+mode+ext);AtomicWriteFile(target,prev);
     int code;
     if(mode=="locked"){
      using(var lk=new FileStream(target,FileMode.Open,FileAccess.Read,FileShare.None)){
       var psi=new ProcessStartInfo(exe,"--atomic-save-child \""+target+"\" \""+src+"\" none"){UseShellExecute=false,CreateNoWindow=true};
       using(var pr=Process.Start(psi)){pr.WaitForExit(30000);code=pr.ExitCode;}
      }
     }else{
      var psi=new ProcessStartInfo(exe,"--atomic-save-child \""+target+"\" \""+src+"\" "+mode){UseShellExecute=false,CreateNoWindow=true};
      using(var pr=Process.Start(psi)){pr.WaitForExit(30000);code=pr.ExitCode;}
     }
     check(tag+": ghi thất bại được báo đúng loại lỗi (mã thoát 3, không phải sập)",code==3);
     var b=File.ReadAllBytes(target);
     check(tag+": bản cũ còn nguyên (SHA-256) và đầy đủ",Sha256Hex(b)==Sha256Hex(prev)&&OutputComplete(ext,b));
     check(tag+": không còn tệp .part",Directory.GetFiles(work,Path.GetFileName(target)+".*.part").Length==0);
     var psi2=new ProcessStartInfo(exe,"--atomic-save-child \""+target+"\" \""+src+"\" none"){UseShellExecute=false,CreateNoWindow=true};
     using(var pr2=Process.Start(psi2)){pr2.WaitForExit(30000);check(tag+": sau khi hết lỗi, xuất lại thành công",pr2.ExitCode==0);}
     check(tag+": đúng bản mới sau xuất lại",Sha256Hex(File.ReadAllBytes(target))==nextHash);
    }
   }
  }catch(Exception e){Console.WriteLine("FAIL: ngoại lệ "+e.GetType().Name+": "+e.Message);ok=false;}
  Console.WriteLine(ok?"AtomicSave selftest: PASS":"AtomicSave selftest: FAIL");
  return ok?0:1;
 }
 static int NativeLoginSelfTest(){
  string dir=Path.Combine(Path.GetTempPath(),"hak-login-test-"+Guid.NewGuid().ToString("N"));string file=Path.Combine(dir,"accounts.bin");
  try{
   const string secret="synthetic-test-only",salt="abcdefghijklmnop";
   string hash;
   using(var kdf=new System.Security.Cryptography.Rfc2898DeriveBytes(secret,Encoding.UTF8.GetBytes(salt),210000,System.Security.Cryptography.HashAlgorithmName.SHA256))hash=PasswordHex(kdf.GetBytes(32));
   var a=new NativeAccount{Id="a",Username="admin",Role="admin",Salt=salt,Hash=hash,Alg="p2",Iter=210000};
   var b=new NativeAccount{Id="b",Username="viewer",Role="view",Salt=salt,Hash=hash,Alg="p2",Iter=210000};
   var d=new NativeAccount{Id="c",Username="disabled",Role="entry",Salt=salt,Hash=hash,Alg="p2",Iter=210000,Disabled=true};
   CreateCredentialStore(file,new CredentialSnapshot{Version=1,PrimaryId="a",Users=new List<NativeAccount>{a,b,d}});
   new PersistentLoginThrottle(file+".lockout").Enroll();
   var login=new NativeLoginCore(file);bool blocked;
   var p=login.Login(" VIEWER ",secret,out blocked);
   if(p==null||blocked||p.Id!="b"||p.Role!="view")return 1;
   if(login.Login("disabled",secret,out blocked)!=null||blocked)return 1;
   if(login.Login("unknown",secret,out blocked)!=null||blocked)return 1;
   if(login.Login("admin","wrong",out blocked)!=null||blocked)return 1;
   p=login.Login("admin",secret,out blocked);if(p==null||p.Role!="admin"||blocked)return 1;
   for(int i=0;i<5;i++)if(login.Login("admin","wrong",out blocked)!=null||blocked)return 1;
   if(login.Login("admin",secret,out blocked)!=null||!blocked)return 1;
   // A new login core must retain the lockout across instance recreation.
   if(new NativeLoginCore(file).Login("admin",secret,out blocked)!=null||!blocked)return 1;
   File.Delete(file+".lockout");
   try{new NativeLoginCore(file).Login("admin",secret,out blocked);return 1;}catch(InvalidDataException){}
   return 0;
  }finally{if(Directory.Exists(dir))Directory.Delete(dir,true);}
 }
 static int CredentialStoreSelfTest(){
  string dir=Path.Combine(Path.GetTempPath(),"hak-credential-test-"+Guid.NewGuid().ToString("N"));string file=Path.Combine(dir,"accounts.bin");
  try{
   var a=new NativeAccount{Id="a",Username="admin",Role="admin",Salt="abcdefghijklmnop",Hash=new string('a',64),Alg="p2",Iter=210000};
   var snapshot=new CredentialSnapshot{Version=1,PrimaryId="a",Users=new List<NativeAccount>{a}};
   CreateCredentialStore(file,snapshot);
   var actual=ReadCredentialStore(file);
   if(actual.PrimaryId!="a"||actual.Users.Count!=1||actual.Users[0].Hash!=a.Hash)return 1;
   var before=File.ReadAllBytes(file);
   try{CreateCredentialStore(file,snapshot);return 1;}catch(IOException){}
   if(!before.SequenceEqual(File.ReadAllBytes(file)))return 1;
   var damaged=(byte[])before.Clone();damaged[damaged.Length/2]^=1;File.WriteAllBytes(file,damaged);
   try{ReadCredentialStore(file);return 1;}catch(System.Security.Cryptography.CryptographicException){}
   File.Delete(file);
   try{ReadCredentialStore(file);return 1;}catch(InvalidDataException){}
   return 0;
  }finally{if(Directory.Exists(dir))Directory.Delete(dir,true);}
 }
 static int NativeAccountsSelfTest(){
  var a=new NativeAccount{Id="a",Username="admin",Role="admin",Salt="abcdefghijklmnop",Hash=new string('a',64),Alg="p2",Iter=210000};
  var b=new NativeAccount{Id="b",Username="entry",Role="entry",Salt=a.Salt,Hash=a.Hash,Alg="p2",Iter=210000};
  var users=new List<NativeAccount>{a,b};
  if(!ValidNativeAccounts(users,"a")||ValidNativeAccounts(users,"b")||ValidNativeAccounts(users,"missing"))return 1;
  a.Disabled=true;if(ValidNativeAccounts(users,"a"))return 1;a.Disabled=false;
  b.Username="admin";if(ValidNativeAccounts(users,"a"))return 1;b.Username="entry";
  b.Id="a";if(ValidNativeAccounts(users,"a"))return 1;b.Id="b";
  b.Role="single";if(ValidNativeAccounts(users,"a"))return 1;b.Role="view";
  b.Iter=1;if(ValidNativeAccounts(users,"a"))return 1;b.Iter=210000;
  b.Disabled=true;return ValidNativeAccounts(users,"a")?0:1;
 }
 static int PasswordSelfTest(string fixture){
  var cases=Json.Deserialize<Dictionary<string,object>[]>(File.ReadAllText(fixture,Encoding.UTF8));
  if(cases==null||cases.Length==0)return 1;
  foreach(var c in cases){bool actual=VerifyPasswordRecord((string)c["secret"],(string)c["salt"],(string)c["hash"],(string)c["alg"],Convert.ToInt32(c["iter"]));if(actual!=(bool)c["expected"])return 1;}
  return 0;
 }
}

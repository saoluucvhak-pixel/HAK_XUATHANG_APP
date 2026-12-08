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
class HAKDocs {
 const int Port=31879,MaxBytes=26*1024*1024;static readonly JavaScriptSerializer Json=new JavaScriptSerializer{MaxJsonLength=45*1024*1024};static readonly SemaphoreSlim Busy=new SemaphoreSlim(1,1);static readonly SemaphoreSlim FileBusy=new SemaphoreSlim(1,1);
 [DllImport("user32.dll")]static extern bool SetForegroundWindow(IntPtr hWnd);
 [DllImport("user32.dll")]static extern void keybd_event(byte bVk,byte bScan,uint dwFlags,UIntPtr dwExtraInfo);
 /* Hộp Lưu phải nổi lên trên cửa sổ trình duyệt: Windows chặn tiến trình nền chiếm foreground → nhấn/nhả ALT 1 lần để được phép SetForegroundWindow. */
 static void ForceForeground(IntPtr h){try{keybd_event(0x12,0,0,UIntPtr.Zero);keybd_event(0x12,0,2,UIntPtr.Zero);SetForegroundWindow(h);}catch{}}
 static string Root {get{return Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,".."));}}
 [System.Runtime.InteropServices.DllImport("shell32.dll")]static extern int SHGetKnownFolderPath(ref Guid id,uint flags,IntPtr token,out IntPtr path);
 static string Downloads(){var id=new Guid("374DE290-123F-4565-9164-39C4925E467B");IntPtr p;int hr=SHGetKnownFolderPath(ref id,0,IntPtr.Zero,out p);if(hr!=0)System.Runtime.InteropServices.Marshal.ThrowExceptionForHR(hr);try{return System.Runtime.InteropServices.Marshal.PtrToStringUni(p);}finally{System.Runtime.InteropServices.Marshal.FreeCoTaskMem(p);}}
 static string DownloadFolder(string name){var root=Path.GetFullPath(Downloads());if(String.IsNullOrWhiteSpace(name))return root;name=name.Trim();if(name.Length>100||name.IndexOfAny(Path.GetInvalidFileNameChars())>=0||name=="."||name==".."||name.EndsWith(".")||name.EndsWith(" ")||System.Text.RegularExpressions.Regex.IsMatch(name,@"^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])($|\.)",System.Text.RegularExpressions.RegexOptions.IgnoreCase))throw new Exception("Tên thư mục không hợp lệ. Không dùng ký tự / \\ : * ? hoặc tên thiết bị Windows.");var target=Path.GetFullPath(Path.Combine(root,name));if(!target.StartsWith(root.TrimEnd(Path.DirectorySeparatorChar)+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new Exception("Thư mục phải nằm trong Downloads.");return target;}
 static string DownloadLog {get{return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"HAK_XUATHANG","download-history.json");}}
 static List<string> SavedDownloads(){try{if(!File.Exists(DownloadLog))return new List<string>();return Json.Deserialize<List<string>>(File.ReadAllText(DownloadLog))??new List<string>();}catch{return new List<string>();}/* lịch sử hỏng không được chặn việc lưu tệp */}
 static void RememberDownload(string path){var paths=SavedDownloads();paths.RemoveAll(p=>String.Equals(p,path,StringComparison.OrdinalIgnoreCase));paths.Insert(0,path);paths=paths.Take(100).ToList();Directory.CreateDirectory(Path.GetDirectoryName(DownloadLog));var temp=DownloadLog+".tmp";File.WriteAllText(temp,Json.Serialize(paths),new UTF8Encoding(false));if(File.Exists(DownloadLog))File.Replace(temp,DownloadLog,null);else File.Move(temp,DownloadLog);}
 static object DownloadAction(Dictionary<string,object> data){var action=(string)Get(data,"action","list");var paths=SavedDownloads();if(action=="list")return new{items=paths.Select(p=>new{path=p,name=Path.GetFileName(p),exists=File.Exists(p)}).ToArray()};var path=(string)Get(data,"path","");if(!paths.Any(p=>String.Equals(p,path,StringComparison.OrdinalIgnoreCase)))throw new Exception("Tệp không nằm trong danh sách đã lưu của app.");if(action=="open"){if(!File.Exists(path))throw new Exception("Tệp đã di chuyển hoặc bị xóa.");if(!new[]{".docx",".xlsx",".zip",".json",".pdf",".txt"}.Contains(Path.GetExtension(path).ToLowerInvariant()))throw new Exception("Mở loại tệp này từ thư mục.");Process.Start(new ProcessStartInfo(path){UseShellExecute=true});}else if(action=="reveal"){if(!File.Exists(path))throw new Exception("Tệp đã di chuyển hoặc bị xóa.");Process.Start(new ProcessStartInfo("explorer.exe","/select,\""+path+"\""){UseShellExecute=true});}else throw new Exception("Unknown file action.");return new{ok=true};}
 static object VerifyDownload(Dictionary<string,object> data){var path=(string)Get(data,"path","");if(!SavedDownloads().Any(p=>String.Equals(p,path,StringComparison.OrdinalIgnoreCase)))throw new Exception("File chưa được lưu qua app.");return FileProof(path);}
 static object FileProof(string path){using(var input=File.OpenRead(path))using(var hash=System.Security.Cryptography.SHA256.Create()){return new{path,sha256=BitConverter.ToString(hash.ComputeHash(input)).Replace("-","").ToLowerInvariant(),size=input.Length};}}
 /* Ghi chứng từ ĐẦU RA nguyên tử (Word/PDF/Excel…): tệp tạm cùng thư mục → ghi đủ + Flush(true) → kiểm kích thước và SHA-256 → File.Replace/Move.
    Tiến trình dừng ở bất kỳ bước nào thì tệp đích hoặc không tồn tại, hoặc còn nguyên bản trước (không bao giờ dở dang); tệp ".part" mồ côi không phải chứng từ và được dọn ở lần lưu sau. */
 static string SaveFault=null; // chỉ đặt bởi tiến trình con của --selftest-atomic-save; không đọc từ môi trường
 static void FaultAt(string stage){if(SaveFault!=null&&SaveFault==stage)System.Diagnostics.Process.GetCurrentProcess().Kill();}
 static readonly System.Text.RegularExpressions.Regex OrphanPart=new System.Text.RegularExpressions.Regex(@"\.[0-9a-f]{32}\.part$");
 static void CleanOrphanParts(string target){
  try{
   var dir=Path.GetDirectoryName(target);var prefix=Path.GetFileName(target)+".";
   foreach(var f in Directory.GetFiles(dir,Path.GetFileName(target)+".*.part")){
    var n=Path.GetFileName(f);
    if(n.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)&&OrphanPart.IsMatch(n)){try{File.Delete(f);}catch(Exception){}}
   }
  }catch(Exception){}
 }
 static string Sha256Hex(byte[] bytes){using(var h=SHA256.Create())return BitConverter.ToString(h.ComputeHash(bytes)).Replace("-","").ToLowerInvariant();}
 static void AtomicWriteFile(string target,byte[] bytes){
  var dir=Path.GetDirectoryName(Path.GetFullPath(target));
  CleanOrphanParts(target);
  string temp=Path.Combine(dir,Path.GetFileName(target)+"."+Guid.NewGuid().ToString("N")+".part");
  FaultAt("before-create");
  try{
   using(var fs=new FileStream(temp,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
    FaultAt("after-temp-create");
    int half=bytes.Length/2;
    fs.Write(bytes,0,half);fs.Flush(true);
    FaultAt("mid-write");
    if(SaveFault=="io-mid-write")throw new IOException("Mô phỏng lỗi ghi giữa chừng (đĩa đầy)");
    fs.Write(bytes,half,bytes.Length-half);fs.Flush(true);
   }
   var written=File.ReadAllBytes(temp);
   if(written.Length!=bytes.Length||Sha256Hex(written)!=Sha256Hex(bytes))throw new IOException("Tệp vừa ghi không khớp nội dung gốc; không thay thế tệp đích.");
   FaultAt("before-replace");
   if(SaveFault=="io-before-replace")throw new IOException("Mô phỏng lỗi thay thế tệp đích");
   if(File.Exists(target))File.Replace(temp,target,null);else File.Move(temp,target);
   FaultAt("after-replace");
  }finally{try{if(File.Exists(temp))File.Delete(temp);}catch(Exception){}}
 }
 static bool OutputComplete(string ext,byte[] b){
  if(b.Length<30)return false;
  if(ext==".docx"||ext==".xlsx"||ext==".zip"){
   if(b[0]!=0x50||b[1]!=0x4B||b[2]!=3||b[3]!=4)return false;
   for(int i=b.Length-22;i>=Math.Max(0,b.Length-22-65535);i--)if(b[i]==0x50&&b[i+1]==0x4B&&b[i+2]==5&&b[i+3]==6)return true;
   return false;
  }
  if(ext==".pdf"){var tail=Encoding.ASCII.GetString(b,Math.Max(0,b.Length-64),Math.Min(64,b.Length));return Encoding.ASCII.GetString(b,0,5)=="%PDF-"&&tail.Contains("%%EOF");}
  return true;
 }
 static byte[] SyntheticOutput(string ext,int size,byte seed){
  var b=new byte[size];for(int i=0;i<size;i++)b[i]=(byte)((i*31+seed)&0xFF);
  if(ext==".pdf"){var head=Encoding.ASCII.GetBytes("%PDF-1.4\n");Array.Copy(head,b,head.Length);var tail=Encoding.ASCII.GetBytes("\n%%EOF\n");Array.Copy(tail,0,b,size-tail.Length,tail.Length);}
  else{b[0]=0x50;b[1]=0x4B;b[2]=3;b[3]=4;b[size-22]=0x50;b[size-21]=0x4B;b[size-20]=5;b[size-19]=6;}
  return b;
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
 static object SaveDownload(Dictionary<string,object> data){
  var name=Path.GetFileName((string)Get(data,"name","ChungTu.docx"));var ext=Path.GetExtension(name).ToLowerInvariant();if(!new[]{".docx",".xlsx",".xls",".csv",".zip",".json",".pdf",".txt",".gs"}.Contains(ext))throw new Exception("Unsupported download format.");
  var bytes=Convert.FromBase64String((string)Get(data,"base64",""));object result=null;Exception error=null;
  var thread=new Thread(()=>{try{using(var dialog=new System.Windows.Forms.SaveFileDialog()){dialog.Title="Lưu chứng từ HAK";dialog.FileName=name;var previous=SavedDownloads().FirstOrDefault();dialog.InitialDirectory=previous!=null&&Directory.Exists(Path.GetDirectoryName(previous))?Path.GetDirectoryName(previous):Downloads();dialog.Filter="Tệp "+ext+"|*"+ext;dialog.DefaultExt=ext.TrimStart('.');dialog.AddExtension=true;dialog.OverwritePrompt=true;dialog.RestoreDirectory=true;using(var owner=new System.Windows.Forms.Form()){owner.ShowInTaskbar=false;owner.TopMost=true;owner.Opacity=0;owner.Width=1;owner.Height=1;owner.StartPosition=System.Windows.Forms.FormStartPosition.CenterScreen;owner.Show();owner.Activate();owner.BringToFront();ForceForeground(owner.Handle);if(dialog.ShowDialog(owner)!=System.Windows.Forms.DialogResult.OK){result=new{canceled=true};return;}AtomicWriteFile(dialog.FileName,bytes);string warning="";try{RememberDownload(dialog.FileName);}catch{warning="Đã lưu tệp nhưng chưa ghi được lịch sử tải.";}result=new{canceled=false,path=dialog.FileName,warning};}}}catch(Exception e){error=e;}});thread.SetApartmentState(ApartmentState.STA);thread.Start();thread.Join();if(error!=null)throw error;return result;
 }
 static object Status(){return new {app="hak-windows-ocr",version=1,backend="Windows.Media.Ocr",languages=OcrEngine.AvailableRecognizerLanguages.Select(l=>l.LanguageTag).ToArray(),maxBytes=MaxBytes};}
 static byte[] ParseFile(string path){var f=new FileInfo(path);if(!f.Exists||f.Length>MaxBytes)throw new Exception("PDF exceeds the 26 MB limit or is missing.");return File.ReadAllBytes(path);}
 static T Win<T>(IAsyncOperation<T> op){var until=DateTime.UtcNow.AddMinutes(2);while(op.Status==AsyncStatus.Started){if(DateTime.UtcNow>until){op.Cancel();throw new TimeoutException("Windows OCR operation timed out.");}Thread.Sleep(15);}return op.GetResults();}
 static void Win(IAsyncAction op){var until=DateTime.UtcNow.AddMinutes(2);while(op.Status==AsyncStatus.Started){if(DateTime.UtcNow>until){op.Cancel();throw new TimeoutException("Windows PDF operation timed out.");}Thread.Sleep(15);}op.GetResults();}
 static Task<object> Read(byte[] bytes,int from,int to,string language,string kind="document"){return Task.Run(()=>ReadSync(bytes,from,to,language,kind));}
 static OcrResult OcrScaled(BitmapDecoder decoder,OcrEngine engine,double scale){
  var transform=new BitmapTransform{ScaledWidth=(uint)Math.Max(1.0,decoder.PixelWidth*scale),ScaledHeight=(uint)Math.Max(1.0,decoder.PixelHeight*scale),InterpolationMode=BitmapInterpolationMode.Fant};
  using(var bitmap=Win(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Premultiplied,transform,ExifOrientationMode.RespectExifOrientation,ColorManagementMode.DoNotColorManage))){
   return Win(engine.RecognizeAsync(bitmap));
  }
 }
 static object ReadImage(byte[] bytes,OcrEngine engine,string tag){
  using(var input=new InMemoryRandomAccessStream()){
   using(var writer=new DataWriter(input)){writer.WriteBytes(bytes);Win<uint>(writer.StoreAsync());writer.DetachStream();} input.Seek(0);
   var decoder=Win(BitmapDecoder.CreateAsync(input));
   // Ảnh chụp điện thoại gửi qua Zalo / email thường rất nhỏ (vd 579x776) → phóng lên tới cạnh dài ~2600 px (tối đa 4 lần) thì Windows OCR mới đọc được chữ nhỏ.
   double max=Math.Min(2600.0,(double)OcrEngine.MaxImageDimension),longSide=Math.Max(decoder.PixelWidth,decoder.PixelHeight);
   double scale=Math.Min(max/longSide,4.0);if(scale<=0)scale=1.0;
   var result=OcrScaled(decoder,engine,scale);
   var positioned=result.Lines.Select(l=>new {text=l.Text,x=l.Words.Min(w=>w.BoundingRect.X),y=l.Words.Min(w=>w.BoundingRect.Y),width=l.Words.Max(w=>w.BoundingRect.Right)-l.Words.Min(w=>w.BoundingRect.X),height=l.Words.Max(w=>w.BoundingRect.Bottom)-l.Words.Min(w=>w.BoundingRect.Y)}).OrderBy(l=>l.y).ToArray();
   var rows=new List<List<int>>();for(int i=0;i<positioned.Length;i++){var l=positioned[i];var row=rows.LastOrDefault(r=>Math.Abs(positioned[r[0]].y-l.y)<Math.Min(positioned[r[0]].height,l.height)*0.6);if(row==null){row=new List<int>();rows.Add(row);}row.Add(i);}
   var rowText=String.Join("\n",rows.Select(r=>String.Join(" : ",r.OrderBy(i=>positioned[i].x).Select(i=>positioned[i].text))));
   // Lượt thứ hai ở độ phóng nhỏ hơn: engine OCR đôi khi đọc được dòng mà lượt đầu bỏ sót (lượt này chỉ bổ sung chữ, không có tọa độ).
   string extra="";try{var second=OcrScaled(decoder,engine,Math.Max(0.5,scale*0.7));extra=String.Join("\n",second.Lines.Select(l=>l.Text));}catch(Exception){}
   var pages=new List<object>();pages.Add(new{page=1,text=String.Join("\n",result.Lines.Select(l=>l.Text)),rowsText=rowText,lines=positioned,supplementalText=extra});
   return new {app="hak-windows-ocr",backend="Windows.Media.Ocr",language=tag,totalPages=1,from=1,to=1,pages,warnings=tag.StartsWith("vi")?new string[0]:new[]{"Windows OCR language is "+tag+". Verify Vietnamese text against the original image."}};
  }
 }
 static object ReadSync(byte[] bytes,int from,int to,string language,string kind){
  bool isPdf=bytes.Length>=5&&Encoding.ASCII.GetString(bytes,0,5)=="%PDF-";
  bool isImage=bytes.Length>16&&((bytes[0]==0xFF&&bytes[1]==0xD8)||(bytes[0]==0x89&&bytes[1]==0x50&&bytes[2]==0x4E&&bytes[3]==0x47)||(bytes[0]==0x42&&bytes[1]==0x4D));
  if(bytes.Length>MaxBytes||!(isPdf||isImage))throw new Exception("Invalid PDF/image or size exceeds 26 MB.");
  var langs=OcrEngine.AvailableRecognizerLanguages;if(langs.Count==0)throw new Exception("Windows has no OCR language installed. Add a supported language in Windows Settings.");
  var lang=langs.FirstOrDefault(l=>l.LanguageTag==language)??langs.FirstOrDefault(l=>l.LanguageTag.StartsWith("vi"))??langs.FirstOrDefault(l=>l.LanguageTag=="en-US")??langs[0];
  var engine=OcrEngine.TryCreateFromLanguage(lang);if(engine==null)throw new Exception("Cannot create Windows OCR engine.");
  if(isImage)return ReadImage(bytes,engine,lang.LanguageTag);
  var pages=new List<object>();
  using(var input=new InMemoryRandomAccessStream()){
   using(var writer=new DataWriter(input)){writer.WriteBytes(bytes);Win<uint>(writer.StoreAsync());writer.DetachStream();} input.Seek(0);
   var pdf=Win(PdfDocument.LoadFromStreamAsync(input));if(from<1)from=1;if(to==0)to=(int)pdf.PageCount;if(from>to||to>pdf.PageCount||to-from+1>60)throw new Exception("Choose a valid page range of at most 60 pages.");
   for(int n=from;n<=to;n++)using(var page=pdf.GetPage((uint)n-1))using(var image=new InMemoryRandomAccessStream()){
    var scale=Math.Min(2.7,Math.Min(3400/page.Size.Width,3400/page.Size.Height));var opt=new PdfPageRenderOptions{DestinationWidth=(uint)(page.Size.Width*scale),DestinationHeight=(uint)(page.Size.Height*scale)};
    Win(page.RenderToStreamAsync(image,opt));image.Seek(0);var decoder=Win(BitmapDecoder.CreateAsync(image));
    using(var bitmap=Win(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Premultiplied))){
     var result=Win(engine.RecognizeAsync(bitmap));
     var positioned=result.Lines.Select(l=>new {text=l.Text,x=l.Words.Min(w=>w.BoundingRect.X),y=l.Words.Min(w=>w.BoundingRect.Y),width=l.Words.Max(w=>w.BoundingRect.Right)-l.Words.Min(w=>w.BoundingRect.X),height=l.Words.Max(w=>w.BoundingRect.Bottom)-l.Words.Min(w=>w.BoundingRect.Y)}).OrderBy(l=>l.y).ToArray();
     var rows=new List<List<int>>();for(int i=0;i<positioned.Length;i++){var l=positioned[i];var row=rows.LastOrDefault(r=>Math.Abs(positioned[r[0]].y-l.y)<Math.Min(positioned[r[0]].height,l.height)*0.6);if(row==null){row=new List<int>();rows.Add(row);}row.Add(i);}
     var rowText=String.Join("\n",rows.Select(r=>String.Join(" : ",r.OrderBy(i=>positioned[i].x).Select(i=>positioned[i].text))));
     var extra=new List<string>();if(kind=="certificate")for(int band=0;band<11;band++){
      var transform=new BitmapTransform{ScaledWidth=band<8?decoder.PixelWidth/2:decoder.PixelWidth,ScaledHeight=decoder.PixelHeight/2,Bounds=new BitmapBounds{X=(uint)(decoder.PixelWidth*(band<8?0.5:1)*(band<4?0:band<8?0.25:0.33)),Y=(uint)(decoder.PixelHeight*0.5*(band<8?0.30+(band%4)*0.12:0.53+(band-8)*0.06)),Width=(uint)(decoder.PixelWidth*(band<8?0.5:1)*(band<4?1:band<8?0.65:0.4)),Height=(uint)(decoder.PixelHeight*0.5*(band<8?0.14:0.08))}};
      using(var crop=Win(decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Premultiplied,transform,ExifOrientationMode.IgnoreExifOrientation,ColorManagementMode.DoNotColorManage))){var part=Win(engine.RecognizeAsync(crop));extra.Add(String.Join("\n",part.Lines.Select(l=>l.Text)));
       var buffer=new Windows.Storage.Streams.Buffer((uint)(crop.PixelWidth*crop.PixelHeight*4));crop.CopyToBuffer(buffer);var pixels=new byte[buffer.Length];using(var reader=DataReader.FromBuffer(buffer)){reader.ReadBytes(pixels);}for(int q=0;q<pixels.Length;q+=4){byte color=(byte)((pixels[q]+pixels[q+1]+pixels[q+2])/3<140?0:255);pixels[q]=pixels[q+1]=pixels[q+2]=color;pixels[q+3]=255;}var originalPixels=(byte[])pixels.Clone();int stride=crop.PixelWidth*4;for(int q=stride+4;q<pixels.Length-stride-4;q+=4)if(originalPixels[q]==0&&(originalPixels[q-4]==255||originalPixels[q+4]==255||originalPixels[q-stride]==255||originalPixels[q+stride]==255))pixels[q]=pixels[q+1]=pixels[q+2]=255;using(var writer=new DataWriter()){writer.WriteBytes(pixels);crop.CopyFromBuffer(writer.DetachBuffer());}var clear=Win(engine.RecognizeAsync(crop));extra.Add(String.Join("\n",clear.Lines.Select(l=>l.Text)));}
     }
     pages.Add(new{page=n,text=String.Join("\n",result.Lines.Select(l=>l.Text)),rowsText=rowText,lines=positioned,supplementalText=String.Join("\n",extra)});
    }
   }
   return new {app="hak-windows-ocr",backend="Windows.Media.Ocr",language=lang.LanguageTag,totalPages=pdf.PageCount,from,to,pages,warnings=lang.LanguageTag.StartsWith("vi")?new string[0]:new[]{"Windows OCR language is "+lang.LanguageTag+". Verify Vietnamese text against the original PDF."}};
  }
 }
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
class DbSession{public List<string> Scope;public string User;public DateTime Exp;public bool Bootstrap;public string Role;public bool Full;public List<string> Companies;}
 static readonly Dictionary<string,DbSession> DbSessions=new Dictionary<string,DbSession>();
 // Pre-login (bootstrap) sessions may use only the few kv keys the sign-in gate needs. Credentials are never writable here.
 static readonly string[] BootstrapPrefixes=new[]{"hak.auth.","hak.license","hak.config.v1","hak.scope.","hak.design.","hak.theme","hak.workingYear","hak.backup.","hak.install","hak.expiry."};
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
 static bool AdminOnlyKv(string key){
  if(String.IsNullOrEmpty(key))return false;
  if(PreferencePrefixes.Any(prefix=>key.StartsWith(prefix,StringComparison.Ordinal)))return false;
  return key.StartsWith("hak.auth.",StringComparison.Ordinal)||key.StartsWith("hak.config.",StringComparison.Ordinal)||key.StartsWith("hak.license",StringComparison.Ordinal)||key.StartsWith("hak.scope.",StringComparison.Ordinal);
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
   if(ses.Bootstrap){
    if(!kv||(kind!="put"&&kind!="del")||!BootstrapKey(KvKeyOf(op),true))return true;
    if(NativeAccounts.Value.Enrolled()&&AdminOnlyKv(KvKeyOf(op)))return true; // đã ghi danh native: khóa quản trị chỉ ghi bằng phiên quản trị đã đăng nhập
   }else if(ses.Role!=null&&kv&&!admin&&(kind=="clear"||(kind!="guard"&&String.IsNullOrEmpty(KvKeyOf(op)))||String.Equals(KvKeyOf(op),"hak.auth.v1",StringComparison.Ordinal)||AdminOnlyKv(KvKeyOf(op))))return true;
  }
  return false;
 }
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
   if(NativeLicenseRegistry.StateOf(null,"hak",100)!="none")return false;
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
   if(NativeLicenseRegistry.StateOf(state,"hak",3000)!="ok"||NativeLicenseRegistry.StateOf(state,"hak",5000)!="expired")return false;
   if(NativeLicenseRegistry.StateOf(state,"qn",3000)!="unlicensed")return false;
   if(NativeLicenseRegistry.StateOf(state,"hak",2700-3601)!="clock")return false; // clock moved back past the last recorded time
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
 static async Task HandleDb(Stream stream,string method,string path,Dictionary<string,string> headers,bool cors){
  int code=200;object resp=null;string why="";
  try{
   string hostHeader;
   if(headers.TryGetValue("Host",out hostHeader)&&!HostOk(hostHeader)){DrainBody(stream,headers);SecLog("host",path,403,"host");await Reply(stream,403,DbErr("host","Địa chỉ máy chủ không hợp lệ.",null),cors);return;}
   if(!headers.ContainsKey("X-HAK-Client")||headers["X-HAK-Client"]!="documents-v1"){DrainBody(stream,headers);SecLog("client",path,403,"client");await Reply(stream,403,DbErr("client","Yêu cầu cục bộ không hợp lệ.",null),cors);return;}
   if(!headers.ContainsKey("X-HAK-Token")||!TokenOk(headers["X-HAK-Token"])){DrainBody(stream,headers);SecLog("token",path,403,"token");await Reply(stream,403,DbErr("token","Thiếu hoặc sai mã bảo vệ của app. Hãy mở app bằng lối tắt HAK.",null),cors);return;}
   if(path.StartsWith("/db/native/",StringComparison.Ordinal)){
    await HandleNativeAccount(stream,method,path,headers,cors);
    return;
   }
   if(method=="GET"&&path=="/db/status"){var db=GetDb();var fi=new FileInfo(db.File);resp=new Dictionary<string,object>{{"app","hak-db"},{"backend","sqlite"},{"active",db.Meta("active_backend")},{"schema",db.SchemaVersion()},{"file",db.File},{"dataDir",DataDir},{"size",fi.Exists?fi.Length:0},{"counts",db.Counts()},{"sqlite",HakDb.LibVersion()}};}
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
     if(ses.Bootstrap&&path=="/db/query"){EnsureKeyCol(data);var kvRows=db.Query(data,ses.Scope);var kept=new List<Dictionary<string,object>>();foreach(var r in (List<Dictionary<string,object>>)kvRows["rows"])if(BootstrapKey(Convert.ToString(r.ContainsKey("key")?r["key"]:null),false))kept.Add(r);RedactAuthRows(kept);kvRows["rows"]=kept;if(kvRows.ContainsKey("total"))kvRows["total"]=(long)kept.Count;resp=kvRows;}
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
     else if(path=="/db/query"){EnsureKeyCol(data);var qr=db.Query(data,ses.Scope);if(String.Equals(Get(data,"table","") as string,"kv",StringComparison.Ordinal)&&(ses.Bootstrap||(ses.Role!=null&&!NativeCan(new NativePrincipal(new NativeAccount{Role=ses.Role}),"users.manage"))))RedactAuthRows((List<Dictionary<string,object>>)qr["rows"]);resp=qr;}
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
     else if(path=="/db/backup"){if(ses.Scope!=null&&!ses.Full)throw new HakDbException("scope","Chỉ tài khoản toàn quyền mới sao lưu toàn bộ cơ sở dữ liệu");var bdir=Get(data,"dir",null) as string;resp=String.IsNullOrEmpty(bdir)?db.Backup(Path.Combine(DataDir,"backups",SafeBackupName((string)Get(data,"name","")))):BackupToDir(db,data,bdir);}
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
   if(method=="OPTIONS"){await Reply(stream,200,new{ok=true},origin=="null");return;}
   if(method=="GET"&&path=="/status"){await Reply(stream,200,Status(),origin=="null");return;}
   if(path.StartsWith("/db/")){await HandleDb(stream,method,path,headers,origin=="null");return;}
   if(method!="POST"||(path!="/ocr"&&path!="/downloads"&&path!="/save-download"&&path!="/download-files"&&path!="/verify-download"&&path!="/install-login/consumed")||!headers.ContainsKey("X-HAK-Client")||headers["X-HAK-Client"]!="documents-v1"){DrainBody(stream,headers);await Reply(stream,403,new{error="Invalid local OCR request."},origin=="null");return;}
   if(!headers.ContainsKey("X-HAK-Token")||!TokenOk(headers["X-HAK-Token"])){DrainBody(stream,headers);await Reply(stream,403,new{error="Thiếu hoặc sai mã bảo vệ của app. Hãy mở app bằng lối tắt HAK (không mở trực tiếp file index.html)."},origin=="null");return;}
   int length;if(!headers.ContainsKey("Content-Length")||!Int32.TryParse(headers["Content-Length"],out length)||length<1||length>36*1024*1024){int declared;if(headers.ContainsKey("Content-Length")&&Int32.TryParse(headers["Content-Length"],out declared)&&declared>0){var sink=new byte[65536];long left=Math.Min((long)declared,256L*1024*1024);try{while(left>0){int got=await stream.ReadAsync(sink,0,(int)Math.Min((long)sink.Length,left));if(got<=0)break;left-=got;}}catch{}}await Reply(stream,413,new{error="Request is too large (limit 36 MB)."},origin=="null");return;}
   var gate=path=="/ocr"?Busy:FileBusy;
   if(path=="/ocr"){if(!await gate.WaitAsync(0)){await Reply(stream,409,new{error="OCR is processing another document. Please wait."},origin=="null");return;}}
   else if(!await gate.WaitAsync(TimeSpan.FromMinutes(10))){await Reply(stream,409,new{error="A Save dialog is still open. Close it and try again."},origin=="null");return;}
   object response=null;int responseCode=200;
   try {var body=new byte[length];int count=0;while(count<length){int n=await stream.ReadAsync(body,count,length-count);if(n==0)throw new Exception("Incomplete request.");count+=n;}
    var data=Json.Deserialize<Dictionary<string,object>>(Encoding.UTF8.GetString(body));
    if(path=="/install-login/consumed"){response=new{ok=InstallLogin.Consume(Root,Convert.ToString(Get(data,"id","")))};}
    else if(path=="/verify-download"){response=VerifyDownload(data);}
    else if(path=="/download-files"){response=DownloadAction(data);}
    else if(path=="/save-download"){response=SaveDownload(data);}
    else if(path=="/downloads"){var action=(string)Get(data,"action","");if(action!="open"&&action!="create")throw new Exception("Unknown folder action.");var name=(string)Get(data,"name","");if(action=="create"&&String.IsNullOrWhiteSpace(name))throw new Exception("Nhập tên thư mục.");var folder=DownloadFolder(name);if(action=="create")Directory.CreateDirectory(folder);if(!Directory.Exists(folder))throw new Exception("Thư mục chưa tồn tại.");Process.Start(new ProcessStartInfo(folder){UseShellExecute=true});response=new{ok=true,path=folder};}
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
 sealed class StartupToken {
  readonly string value;
  readonly Stopwatch age=Stopwatch.StartNew();
  internal StartupToken(string value){this.value=value;}
  internal bool Active {get{return age.Elapsed<StartupTokenTtl;}}
  internal bool Matches(string given){return Matches(given,age.Elapsed);}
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
 static bool TokenOk(string given){var token=startupToken;return token!=null&&token.Matches(given);}
 /* Đọc bỏ phần thân yêu cầu trước khi trả lỗi: đóng kết nối khi còn dữ liệu chưa đọc làm Windows gửi RST → trình duyệt chỉ thấy "Failed to fetch" thay vì lỗi 403 rõ ràng. */
 static void DrainBody(Stream s,Dictionary<string,string> h){int n;if(h.ContainsKey("Content-Length")&&Int32.TryParse(h["Content-Length"],out n)&&n>0){var buf=new byte[65536];long left=Math.Min((long)n,64L*1024*1024);try{while(left>0){int r=s.Read(buf,0,(int)Math.Min((long)buf.Length,left));if(r<=0)break;left-=r;}}catch{}}}
 static async Task Reply(Stream s,int code,object data,bool cors){byte[] bytes;try{bytes=Encoding.UTF8.GetBytes(Json.Serialize(data));}catch(InvalidOperationException){code=500;bytes=Encoding.UTF8.GetBytes("{\"error\":{\"code\":\"too-large\",\"message\":\"Kết quả vượt 45 MB. Hãy truy vấn theo từng phần (limit / offset).\"}}");}var head="HTTP/1.1 "+code+" "+(code==200?"OK":"Error")+"\r\nContent-Type: application/json; charset=utf-8\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: "+bytes.Length+"\r\n"+(cors?"Access-Control-Allow-Origin: null\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type, X-HAK-Client, X-HAK-Token, X-HAK-Session\r\nAccess-Control-Allow-Private-Network: true\r\n":"")+"\r\n";var h=Encoding.ASCII.GetBytes(head);await s.WriteAsync(h,0,h.Length);await s.WriteAsync(bytes,0,bytes.Length);}
 static void Serve(){
  using(var single=new Mutex(false,"Local\\HAK.WindowsOCR.31879")){
   try{if(!single.WaitOne(0))return;}catch(AbandonedMutexException){/* mutex đã thuộc phiên này */}
   var listener=new TcpListener(IPAddress.Loopback,Port);
   var requests=new List<Task>();
   try{
    var token=new StartupToken(NewToken(TokenFile));
    startupToken=token;
    listener.Start(512);
    while(token.Active){
     if(!listener.Server.Poll(200000,SelectMode.SelectRead))continue;
     if(!token.Active)break;
     var client=listener.AcceptTcpClient();
     requests.RemoveAll(request=>request.IsCompleted);
     requests.Add(Task.Run(async()=>{try{await Handle(client);}catch{client.Close();}}));
    }
   }finally{
    listener.Stop();
    // Hết hạn thì ngừng nhận yêu cầu mới; giao dịch đang chạy được hoàn tất trước khi thoát.
    try{Task.WaitAll(requests.ToArray());}
    finally{startupToken=null;try{File.Delete(TokenFile);}finally{single.ReleaseMutex();}}
   }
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
    if(s==null||s.Version!=1||s.Failures<0||s.Failures>5||s.LastSeen<1||s.LastSeen>DateTime.MaxValue.Ticks||
       (s.Failures==5?(s.BlockedUntil<=0||s.BlockedUntil>DateTime.MaxValue.Ticks):s.BlockedUntil!=0))
     throw new InvalidDataException("Invalid native lockout.");
    return s;
   }finally{Array.Clear(raw,0,raw.Length);}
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
  internal void Enroll(){Locked(()=>{Write(new NativeLockoutState{Version=1,LastSeen=utc()},true);return true;});}
  internal bool Attempt(Func<bool> verify,out bool blocked){
   bool denied=false;
   bool ok=Locked(()=>{
    var s=Read();long now=utc();
    if(now<s.LastSeen)throw new InvalidDataException("Native lockout clock rollback.");
    s.LastSeen=now;
    if(s.BlockedUntil>now){denied=true;Write(s,false);return false;}
    if(s.BlockedUntil!=0){s.BlockedUntil=0;s.Failures=0;}
    // Reserve a failure before verification: interruption cannot reset attempts.
    if(++s.Failures>=5){s.Failures=5;s.BlockedUntil=checked(now+TimeSpan.FromSeconds(30).Ticks);}
    Write(s,false);
    if(!verify())return false;
    s.Failures=0;s.BlockedUntil=0;Write(s,false);return true;
   });
   blocked=denied;return ok;
  }
  internal static bool SelfTest(){
   string dir=Path.Combine(Path.GetTempPath(),"hak-throttle-"+Guid.NewGuid().ToString("N"));
   Directory.CreateDirectory(dir);
   try{
    string file=Path.Combine(dir,"lockout.bin");long now=DateTime.UtcNow.Ticks;bool blocked;
    var t=new PersistentLoginThrottle(file,()=>now);t.Enroll();
    for(int i=0;i<5;i++)if(t.Attempt(()=>false,out blocked)||blocked)return false;
    t=new PersistentLoginThrottle(file,()=>now);
    if(t.Attempt(()=>true,out blocked)||!blocked)return false;
    now+=TimeSpan.FromSeconds(30).Ticks;
    if(!t.Attempt(()=>true,out blocked)||blocked)return false;
    now--;try{t.Attempt(()=>true,out blocked);return false;}catch(InvalidDataException){}
    now++;File.Delete(file);
    try{t.Attempt(()=>true,out blocked);return false;}catch(InvalidDataException){}
    return true;
   }finally{Directory.Delete(dir,true);}
  }
 }
 internal sealed class NativeLoginCore {
  readonly string file;
  readonly PersistentLoginThrottle throttle;
  internal NativeLoginCore(string credentialFile){file=credentialFile;throttle=new PersistentLoginThrottle(credentialFile+".lockout");}
  internal NativePrincipal Login(string username,string secret,out bool blocked){
   NativePrincipal principal=null;
   bool ok=throttle.Attempt(()=>{
    string revision;var snapshot=ReadCredentialStore(file,out revision);
    var name=(username??"").Trim().ToLowerInvariant();
    var account=snapshot.Users.FirstOrDefault(u=>u.Username==name);
    if(account==null||account.Disabled){
     VerifyPasswordRecord(secret,"hak-dummy-salt-v1",new string('0',64),"p2",210000);
     return false;
    }
    if(!VerifyPasswordRecord(secret,account.Salt,account.Hash,account.Alg,account.Iter))return false;
    bool primary=String.Equals(account.Id,snapshot.PrimaryId,StringComparison.Ordinal);principal=new NativePrincipal(account,AccountRevision(account,primary));principal.Primary=primary;return true;
   },out blocked);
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
  static object Account(NativePrincipal p){return new{id=p.Id,username=p.Username,role=p.Role};}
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
    try{bool blocked;var verified=login.Login(username,password,out blocked);if(verified!=null)return true;code=401;err=DbErr("wrong-password","Mật khẩu xác nhận không đúng.",null);return false;}
    catch(Exception e){if(!RegistryProblem(e))throw;code=503;err=DbErr("native-auth-unavailable","Đăng nhập native chưa khả dụng.",null);return false;}
   }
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
   lock(EnrollGate){
    NativePrincipal verified;
    try{bool blocked;verified=login.Login(account.Username,password,out blocked);}
    catch(Exception e){if(!RegistryProblem(e))throw;code=503;return DbErr("native-auth-unavailable","Đăng nhập native chưa khả dụng.",null);}
    if(verified==null||!String.Equals(verified.Id,account.Id,StringComparison.Ordinal)){code=401;return DbErr("wrong-password","Mật khẩu xác nhận không đúng.",null);}
    LicenseState state;
    try{state=licenses.Load();}catch(Exception e){if(!RegistryProblem(e))throw;code=503;return DbErr("license-unavailable","Không đọc được sổ giấy phép.",null);}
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
   if(state!=null)foreach(var e in state.Entries)entries.Add(new Dictionary<string,object>{{"companyId",e.CompanyId},{"tax",e.Tax},{"name",e.Name},{"expiresAt",e.ExpiresAt},{"state",NativeLicenseRegistry.StateOf(state,e.CompanyId,now)}});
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
    try{bool blocked;verified=login.Login(account.Username,current,out blocked);}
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
   string permission=write&&!denialOnly?"biz.write":path=="/db/backup"?"backup.run":"report.read";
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
   string licenseState=NativeLicenseRegistry.StateOf(lic,context.Active,now);
   if(enforced&&licenseState=="unlicensed"){code=403;err=DbErr("license-missing","Công ty đang làm việc chưa có giấy phép hợp lệ.",null);return null;}
   if(write&&!denialOnly&&(licenseState=="expired"||licenseState=="clock")){code=403;err=DbErr("license-expired",licenseState=="clock"?"Đồng hồ máy bị lùi so với lần ghi nhận trước; tạm chặn ghi nghiệp vụ.":"Giấy phép của công ty đã hết hạn: chỉ xem, xuất và sao lưu.",null);return null;}
   code=200;
   // Writes stay in the active company for everyone. Reads: the install administrator (primary) sees every licensed company; others only their licensed companies.
   List<string> licensed=enforced?lic.Entries.Select(x=>x.CompanyId).ToList():null;
   List<string> readScope=context.ReadScope(true);
   if(licensed!=null)readScope=readScope.Where(c=>licensed.Contains(c)).ToList();
   List<string> scope=write?new List<string>{context.Active}:account.Primary?licensed:readScope;
   return new DbSession{Scope=scope,Full=account.Primary,User=account.Username,Role=account.Role,Companies=account.Companies==null?null:new List<string>(account.Companies),Exp=DateTime.UtcNow.AddMinutes(1)};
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
    string ls=NativeLicenseRegistry.StateOf(lic,sessions.ContextOf(id).Active,NowSeconds());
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
     bool blocked;
     var principal=login.Login(user,password,out blocked);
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
 [STAThread]static int Main(string[] args){try{
  if(args.Length==2&&args[0]=="--selftest-password")return PasswordSelfTest(args[1]);
  if(args.Length==1&&args[0]=="--selftest-denial-audit")return DenialAuditSelfTest();
  if(args.Length==2&&args[0]=="--selftest-atomic-save")return AtomicSaveSelfTest(args[1]);
  if(args.Length==4&&args[0]=="--atomic-save-child")return AtomicSaveChild(args[1],args[2],args[3]);
  if(args.Length==1&&args[0]=="--selftest-login-throttle")return LoginThrottle.SelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-native-accounts")return NativeAccountsSelfTest();
  if(args.Length==1&&args[0]=="--selftest-credential-store")return CredentialStoreSelfTest();
  if(args.Length==1&&args[0]=="--selftest-native-login")return NativeLoginSelfTest();
  if(args.Length==1&&args[0]=="--selftest-native-account-routes")return NativeAccountRoutes.SelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-native-sessions")return NativeSessionRegistry.SelfTest()?0:1;
  if(args.Length==2&&args[0]=="--selftest-native-permissions")return NativePermissionSelfTest(args[1]);
  if(args.Length==1&&args[0]=="--selftest-company-context")return NativeCompanyContext.SelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-persistent-lockout")return PersistentLoginThrottle.SelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-owned-query")return OwnedQuerySelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-ownership-migration")return OwnershipMigrationSelfTest()?0:1;
  if(args.Length==1&&args[0]=="--selftest-token-rotation")return TokenRotationSelfTest()?0:1;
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
  // Nhiều cửa sổ dùng máy chủ đang chạy; trình mở app không đọc lại hoặc thay đổi mã.
  using(var launch=new Mutex(false,"Local\\HAK.Launch.31879")){
   try{if(!launch.WaitOne(15000))return 1;}catch(AbandonedMutexException){/* mutex đã thuộc phiên này */}
   try{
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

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
 static object DownloadAction(Dictionary<string,object> data){var action=(string)Get(data,"action","list");var paths=SavedDownloads();if(action=="list")return new{items=paths.Select(p=>new{path=p,name=Path.GetFileName(p),exists=File.Exists(p)}).ToArray()};var path=(string)Get(data,"path","");if(!paths.Any(p=>String.Equals(p,path,StringComparison.OrdinalIgnoreCase)))throw new Exception("Tệp không nằm trong danh sách đã lưu của app.");if(action=="open"){if(!File.Exists(path))throw new Exception("Tệp đã di chuyển hoặc bị xóa.");if(!new[]{".docx",".xlsx",".zip",".json",".pdf",".txt"}.Contains(Path.GetExtension(path).ToLowerInvariant()))throw new Exception("Mở loại tệp này từ thư mục.");Process.Start(new ProcessStartInfo(path){UseShellExecute=true});}else if(action=="reveal"){if(!File.Exists(path))throw new Exception("Tệp đã di chuyển hoặc bị xóa.");if(path.Any(c=>Char.IsControl(c)||c=='"'))throw new Exception("Đường dẫn không hợp lệ.");Process.Start(new ProcessStartInfo(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows),"explorer.exe"),"/select,\""+path+"\""){UseShellExecute=false});}else throw new Exception("Unknown file action.");return new{ok=true};}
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
 static object SaveDownload(Dictionary<string,object> data){
  var name=Path.GetFileName((string)Get(data,"name","ChungTu.docx"));var ext=Path.GetExtension(name).ToLowerInvariant();if(!new[]{".docx",".xlsx",".xls",".csv",".zip",".json",".pdf",".txt",".gs"}.Contains(ext))throw new Exception("Unsupported download format.");
  var bytes=Convert.FromBase64String((string)Get(data,"base64",""));object result=null;Exception error=null;
  var thread=new Thread(()=>{try{using(var dialog=new System.Windows.Forms.SaveFileDialog()){dialog.Title="Lưu chứng từ HAK";dialog.FileName=name;var previous=SavedDownloads().FirstOrDefault();dialog.InitialDirectory=previous!=null&&Directory.Exists(Path.GetDirectoryName(previous))?Path.GetDirectoryName(previous):Downloads();dialog.Filter="Tệp "+ext+"|*"+ext;dialog.DefaultExt=ext.TrimStart('.');dialog.AddExtension=true;dialog.OverwritePrompt=true;dialog.RestoreDirectory=true;using(var owner=new System.Windows.Forms.Form()){owner.ShowInTaskbar=false;owner.TopMost=true;owner.Opacity=0;owner.Width=1;owner.Height=1;owner.StartPosition=System.Windows.Forms.FormStartPosition.CenterScreen;owner.Show();owner.Activate();owner.BringToFront();ForceForeground(owner.Handle);if(dialog.ShowDialog(owner)!=System.Windows.Forms.DialogResult.OK){result=new{canceled=true};return;}AtomicWriteFile(dialog.FileName,bytes);string warning="";try{RememberDownload(dialog.FileName);}catch{warning="Đã lưu tệp nhưng chưa ghi được lịch sử tải.";}result=new{canceled=false,path=dialog.FileName,warning};}}}catch(Exception e){error=e;}});thread.SetApartmentState(ApartmentState.STA);thread.Start();thread.Join();if(error!=null)throw error;return result;
 }
}

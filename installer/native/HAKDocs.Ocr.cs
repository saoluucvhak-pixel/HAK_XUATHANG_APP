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
}

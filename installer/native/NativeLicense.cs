// Xác minh giấy phép HAK V4 tại lớp native: chữ ký Ed25519 (BouncyCastle.Cryptography, KHÔNG tự viết thuật toán) + sổ giấy phép DPAPI.
// Định dạng khớp app/js/auth-license.js và công cụ cấp phép: HAK4.<yêu cầu>, HAKA4.<chữ ký 64 byte>, .haksetup (haksetup-ed25519-v4).
// C# 5 (csc.exe của .NET Framework 4): không dùng cú pháp mới hơn.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Web.Script.Serialization;
using Org.BouncyCastle.Crypto.Agreement;
using Org.BouncyCastle.Crypto.Digests;
using Org.BouncyCastle.Crypto.Engines;
using Org.BouncyCastle.Crypto.Generators;
using Org.BouncyCastle.Crypto.Modes;
using Org.BouncyCastle.Crypto.Parameters;
using Org.BouncyCastle.Crypto.Signers;

internal sealed class LicenseResult
{
    public string Reason = "";
    public string Tax, Name, Machine, WireHash;
    public long IssuedAt, ExpiresAt;
}

internal static class LicenseV4
{
    internal const string Product = "com.hakgroup.xuathang";
    // Khóa công khai production của HAK (giống app/js/recovery-key.js). Không đổi.
    internal const string ProductionPublicKey = "aS9Vy_CfraLPjzI_TEcJWjDoccAnhxdN_E54iPQOE_E";
    const string SetupFormat = "haksetup-ed25519-v4";
    const int MaxSetupBytes = 32768;
    static readonly UTF8Encoding Strict = new UTF8Encoding(false, true);

    internal static string ToB64Url(byte[] bytes)
    {
        return Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    }
    internal static byte[] FromB64Url(string text, int expected)
    {
        if (text == null || !Regex.IsMatch(text, "^[A-Za-z0-9_-]+$")) throw new FormatException("base64url");
        var padded = text.Replace('-', '+').Replace('_', '/');
        while (padded.Length % 4 != 0) padded += "=";
        var bytes = Convert.FromBase64String(padded);
        if (ToB64Url(bytes) != text) throw new FormatException("base64url canonical");
        if (expected > 0 && bytes.Length != expected) throw new FormatException("length");
        return bytes;
    }
    static Dictionary<string, object> Json(byte[] utf8)
    {
        var d = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(Strict.GetString(utf8));
        if (d == null) throw new FormatException("json");
        return d;
    }
    static string Text(Dictionary<string, object> d, string key)
    {
        object v;
        return d.TryGetValue(key, out v) ? v as string : null;
    }
    internal static string NormTax(string raw)
    {
        var t = Regex.Replace(raw ?? "", @"[\s.]", "").ToUpperInvariant();
        var m = Regex.Match(t, @"^(\d{10})-?(\d{3})$");
        return m.Success ? m.Groups[1].Value + "-" + m.Groups[2].Value : t;
    }
    internal static string WireHash(string wire)
    {
        using (var sha = SHA256.Create()) return ToB64Url(sha.ComputeHash(Encoding.UTF8.GetBytes(wire)));
    }
    static bool Verify(byte[] publicKey, byte[] signature, string message)
    {
        var data = Encoding.UTF8.GetBytes(message);
        var signer = new Ed25519Signer();
        signer.Init(false, new Ed25519PublicKeyParameters(publicKey, 0));
        signer.BlockUpdate(data, 0, data.Length);
        return signer.VerifySignature(signature);
    }
    static LicenseResult Fail(string reason) { return new LicenseResult { Reason = reason }; }

    // Xác minh đầy đủ một cặp mã HAKA4 + .haksetup cho yêu cầu HAK4 `wire`, rồi giải mã thông tin công ty bằng khóa riêng X25519 của yêu cầu.
    // expectedMachine (mã cài đặt) và expectedTax (MST) là tùy chọn: có thì phải khớp. Không tin bất kỳ dữ liệu "đã xác minh" nào do renderer khai.
    internal static LicenseResult Open(string pubX, string wire, string code, string setupJson, string privX, string privD, long nowSec, string expectedMachine, string expectedTax)
    {
        byte[] pub;
        try { pub = FromB64Url(pubX, 32); } catch (Exception) { return Fail("Khóa công khai của HAK không đúng định dạng."); }

        Dictionary<string, object> request;
        string machine;
        try
        {
            if (wire == null || !wire.StartsWith("HAK4.", StringComparison.Ordinal) || wire.Length > 1024) throw new FormatException();
            request = Json(FromB64Url(wire.Substring(5), 0));
            FromB64Url(Text(request, "machine"), 16);
            FromB64Url(Text(request, "nonce"), 16);
            FromB64Url(Text(request, "key"), 32);
            machine = Text(request, "machine");
        }
        catch (Exception) { return Fail("Yêu cầu không đúng định dạng HAK4."); }
        if (Text(request, "product") != Product) return Fail("Yêu cầu không thuộc sản phẩm này.");
        if (expectedMachine != null && !String.Equals(machine, expectedMachine, StringComparison.Ordinal)) return Fail("Yêu cầu không thuộc bản cài này.");

        byte[] reply;
        try
        {
            var m = Regex.Match(Regex.Replace(code ?? "", @"\s+", ""), "^HAKA4\\.([A-Za-z0-9_-]+)$");
            if (!m.Success) throw new FormatException();
            reply = FromB64Url(m.Groups[1].Value, 64);
        }
        catch (Exception) { return Fail("Mã cấp phép không đúng định dạng (bắt đầu bằng HAKA4.)."); }

        Dictionary<string, object> setup;
        string body, signatureText;
        try
        {
            if (setupJson == null || setupJson.Length > MaxSetupBytes) throw new FormatException();
            setup = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(setupJson);
            body = Text(setup, "body");
            signatureText = Text(setup, "signature");
            if (Text(setup, "format") != SetupFormat || body == null || signatureText == null) throw new FormatException();
        }
        catch (Exception) { return Fail("Chọn file .haksetup do HAK cấp cùng mã."); }
        byte[] setupSignature;
        try { setupSignature = FromB64Url(signatureText, 64); } catch (Exception) { return Fail("File .haksetup không đúng định dạng."); }

        try
        {
            if (!Verify(pub, reply, "hak-unlock-v4\n" + wire)) return Fail("Mã cấp phép không khớp yêu cầu của bản cài này.");
            if (!Verify(pub, setupSignature, "hak-setup-v4\n" + body)) return Fail("File .haksetup không do HAK cấp hoặc đã bị sửa.");
        }
        catch (Exception) { return Fail("Không xác minh được chữ ký giấy phép."); }

        Dictionary<string, object> content;
        try { content = Json(FromB64Url(body, 0)); } catch (Exception) { return Fail("File .haksetup không đọc được."); }
        if (!String.Equals(Text(content, "request"), wire, StringComparison.Ordinal)) return Fail("File .haksetup thuộc yêu cầu khác.");
        long issuedAt, expiresAt;
        try
        {
            object a, b;
            if (!content.TryGetValue("issuedAt", out a) || !content.TryGetValue("expiresAt", out b)) throw new FormatException();
            var ia = Convert.ToDouble(a); var ea = Convert.ToDouble(b);
            if (Double.IsNaN(ia) || Double.IsNaN(ea) || Double.IsInfinity(ia) || Double.IsInfinity(ea)) throw new FormatException();
            issuedAt = (long)ia; expiresAt = (long)ea;
        }
        catch (Exception) { return Fail("File .haksetup thiếu thông tin hạn dùng."); }
        if (expiresAt <= nowSec) return Fail("Giấy phép đã hết hạn.");
        if (issuedAt > nowSec + 86400) return Fail("Giấy phép có ngày cấp ở tương lai.");

        Dictionary<string, object> company;
        try
        {
            var priv = new X25519PrivateKeyParameters(FromB64Url(privD, 32), 0);
            var expectedKey = FromB64Url(Text(request, "key"), 32);
            var derived = priv.GeneratePublicKey().GetEncoded();
            if (!derived.SequenceEqual(expectedKey) || (privX != null && privX != Text(request, "key"))) return Fail("Khóa của yêu cầu này không còn trên máy.");
            var ephemeral = new X25519PublicKeyParameters(FromB64Url(Text(content, "ephemeral"), 32), 0);
            var agreement = new X25519Agreement();
            agreement.Init(priv);
            var shared = new byte[agreement.AgreementSize];
            agreement.CalculateAgreement(ephemeral, shared, 0);
            var hkdf = new HkdfBytesGenerator(new Sha256Digest());
            hkdf.Init(new HkdfParameters(shared, Encoding.UTF8.GetBytes(wire), Encoding.UTF8.GetBytes("hak-company-v4")));
            var key = new byte[32];
            hkdf.GenerateBytes(key, 0, 32);
            Array.Clear(shared, 0, shared.Length);
            var gcm = new GcmBlockCipher(new AesEngine());
            gcm.Init(false, new AeadParameters(new KeyParameter(key), 128, FromB64Url(Text(content, "iv"), 12), Encoding.UTF8.GetBytes(wire)));
            var cipher = FromB64Url(Text(content, "ciphertext"), 0);
            var plain = new byte[gcm.GetOutputSize(cipher.Length)];
            var n = gcm.ProcessBytes(cipher, 0, cipher.Length, plain, 0);
            n += gcm.DoFinal(plain, n);
            Array.Clear(key, 0, key.Length);
            var exact = new byte[n];
            Array.Copy(plain, exact, n);
            company = Json(exact);
        }
        catch (Exception) { return Fail("Không giải mã được thông tin công ty trong giấy phép."); }
        var name = (Text(company, "TenCty") ?? "").Trim();
        var tax = NormTax(Text(company, "MST"));
        var maHs = Text(company, "MaHS");
        if (String.IsNullOrEmpty(maHs) || !Regex.IsMatch(maHs, @"^\d{10}$")) return Fail("Mã HS trong giấy phép phải là chuỗi đúng 10 chữ số.");
        if (name.Length == 0 || !Regex.IsMatch(tax, @"^(\d{10}|\d{10}-\d{3}|\d{13})$")) return Fail("Giấy phép không có thông tin công ty hợp lệ.");
        if (expectedTax != null && !String.Equals(NormTax(expectedTax), tax, StringComparison.Ordinal)) return Fail("Mã số thuế trong giấy phép không khớp công ty.");
        return new LicenseResult { Tax = tax, Name = name, Machine = machine, IssuedAt = issuedAt, ExpiresAt = expiresAt, WireHash = WireHash(wire) };
    }
}

public sealed class LicenseEntry
{
    public string Tax { get; set; }
    public string CompanyId { get; set; }
    public string Name { get; set; }
    public long IssuedAt { get; set; }
    public long ExpiresAt { get; set; }
    public long RegisteredAt { get; set; }
    public string WireHash { get; set; }
}
public sealed class LicenseState
{
    public int Version { get; set; }
    public string InstallationId { get; set; }
    public long LastSeen { get; set; }
    public List<LicenseEntry> Entries { get; set; }
}

// Sổ giấy phép đã được native xác minh chữ ký, niêm bằng DPAPI CurrentUser. Chỉ native ghi; renderer không thể thêm/sửa/xóa mục.
internal sealed class NativeLicenseRegistry
{
    static readonly byte[] Entropy = Encoding.UTF8.GetBytes("HAK_XUATHANG/native-licenses/v1");
    const long ClockToleranceSeconds = 300;
    static readonly object RegistryGate = new object();
    readonly string file;
    internal NativeLicenseRegistry(string path) { file = path; }
    internal string Path { get { return file; } }

    // null = chưa có sổ (bản chưa đăng ký giấy phép ở native). Ném InvalidDataException/CryptographicException nếu sổ hỏng (xử lý fail-closed).
    internal LicenseState Load()
    {
        byte[] sealedBytes = null;
        for (int attempt = 0; attempt < 4; attempt++)
        {
            try
            {
                if (!File.Exists(file)) return null;
                var info = new FileInfo(file);
                if (info.Length < 1 || info.Length > 1048576 || (info.Attributes & FileAttributes.ReparsePoint) != 0) throw new InvalidDataException("license registry");
                using (var stream = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                {
                    if (stream.Length < 1 || stream.Length > 1048576) throw new InvalidDataException("license registry");
                    sealedBytes = new byte[(int)stream.Length];
                    int read = 0;
                    while (read < sealedBytes.Length)
                    {
                        int n = stream.Read(sealedBytes, read, sealedBytes.Length - read);
                        if (n == 0) throw new IOException("license registry read");
                        read += n;
                    }
                }
                break;
            }
            catch (IOException) { if (attempt == 3) throw; System.Threading.Thread.Sleep(25); }
        }
        var raw = ProtectedData.Unprotect(sealedBytes, Entropy, DataProtectionScope.CurrentUser);
        try
        {
            var state = new JavaScriptSerializer().Deserialize<LicenseState>(Encoding.UTF8.GetString(raw));
            if (state == null || state.Version != 1 || state.Entries == null || state.Entries.Count > 200 || String.IsNullOrEmpty(state.InstallationId)) throw new InvalidDataException("license registry");
            var taxes = new HashSet<string>(StringComparer.Ordinal);
            var ids = new HashSet<string>(StringComparer.Ordinal);
            foreach (var e in state.Entries)
            {
                if (e == null || String.IsNullOrEmpty(e.Tax) || String.IsNullOrEmpty(e.CompanyId) || !taxes.Add(e.Tax) || !ids.Add(e.CompanyId)) throw new InvalidDataException("license registry");
            }
            return state;
        }
        finally { Array.Clear(raw, 0, raw.Length); Array.Clear(sealedBytes, 0, sealedBytes.Length); }
    }
    internal void Save(LicenseState state)
    {
        var raw = Encoding.UTF8.GetBytes(new JavaScriptSerializer().Serialize(state));
        try
        {
            var sealedBytes = ProtectedData.Protect(raw, Entropy, DataProtectionScope.CurrentUser);
            Directory.CreateDirectory(System.IO.Path.GetDirectoryName(System.IO.Path.GetFullPath(file)));
            var temp = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                using (var stream = new FileStream(temp, FileMode.CreateNew, FileAccess.Write, FileShare.None)) { stream.Write(sealedBytes, 0, sealedBytes.Length); stream.Flush(true); }
                if (File.Exists(file)) File.Replace(temp, file, null); else File.Move(temp, file);
            }
            finally { if (File.Exists(temp)) File.Delete(temp); }
        }
        finally { Array.Clear(raw, 0, raw.Length); }
    }
    // Đăng ký/gia hạn một giấy phép đã xác minh. Ràng buộc công ty↔MST không đổi; giấy phép cũ hơn không thay được giấy phép mới hơn.
    internal string Register(LicenseResult r, string companyId, long nowSec, out LicenseState saved)
    {
        saved = null;
        lock (RegistryGate)
        {
            FileStream guard = null;
            var lockFile = file + ".lock";
            var deadline = DateTime.UtcNow.AddSeconds(5);
            while (guard == null)
            {
                try { guard = new FileStream(lockFile, FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None); }
                catch (IOException) { if (DateTime.UtcNow >= deadline) throw; System.Threading.Thread.Sleep(25); }
            }
            using (guard)
            {
                var state = Load();
                if (state == null) state = new LicenseState { Version = 1, InstallationId = r.Machine, LastSeen = nowSec, Entries = new List<LicenseEntry>() };
                if (!String.Equals(state.InstallationId, r.Machine, StringComparison.Ordinal)) return "Giấy phép thuộc bản cài khác.";
                var existing = state.Entries.FirstOrDefault(e => e.Tax == r.Tax);
                var taken = state.Entries.FirstOrDefault(e => e.CompanyId == companyId);
                if (taken != null && taken.Tax != r.Tax) return "Công ty này đã gắn với một giấy phép khác.";
                if (existing != null && existing.CompanyId != companyId) return "Giấy phép này đã gắn với công ty khác trong bản cài.";
                if (existing != null && r.IssuedAt < existing.IssuedAt) return "Giấy phép cũ hơn giấy phép đã đăng ký.";
                var entry = new LicenseEntry { Tax = r.Tax, CompanyId = companyId, Name = r.Name, IssuedAt = r.IssuedAt, ExpiresAt = r.ExpiresAt, RegisteredAt = nowSec, WireHash = r.WireHash };
                if (existing != null) state.Entries.Remove(existing);
                state.Entries.Add(entry);
                state.LastSeen = Math.Max(state.LastSeen, nowSec);
                Save(state);
                saved = state;
                return "";
            }
        }
    }
    // Trạng thái hiệu lực của một công ty theo sổ: null state = chưa áp dụng ở native.
    internal static string EvaluateState(LicenseState state, string companyId, long nowSec)
    {
        if (state == null || state.Entries.Count == 0) return "none";
        if (nowSec < state.LastSeen - ClockToleranceSeconds) return "clock";
        var e = state.Entries.FirstOrDefault(x => x.CompanyId == companyId);
        if (e == null) return "unlicensed";
        return e.ExpiresAt <= nowSec ? "expired" : "ok";
    }
    // Runtime check records forward movement. Durable writes are throttled to five minutes or a UTC day rollover.
    internal string StateOf(LicenseState state, string companyId, long nowSec)
    {
        lock (RegistryGate)
        {
            var status = EvaluateState(state, companyId, nowSec);
            if (state == null || state.Entries.Count == 0 || status == "clock" || nowSec <= state.LastSeen) return status;
            var previous = state.LastSeen;
            state.LastSeen = nowSec;
            var epoch = new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc);
            var dayChanged = epoch.AddSeconds(previous).Date != epoch.AddSeconds(nowSec).Date;
            if (nowSec - previous < 300 && !dayChanged) return status;
            FileStream guard = null;
            var deadline = DateTime.UtcNow.AddMilliseconds(250);
            try
            {
                while (guard == null)
                {
                    try { guard = new FileStream(file + ".lock", FileMode.OpenOrCreate, FileAccess.ReadWrite, FileShare.None); }
                    catch (IOException) { if (DateTime.UtcNow >= deadline) { state.LastSeen = previous; return "clock"; } System.Threading.Thread.Sleep(20); }
                }
                using (guard)
                {
                    var current = Load();
                    if (current == null || current.Entries.Count == 0) { state.LastSeen = previous; return "none"; }
                    var currentStatus = EvaluateState(current, companyId, nowSec);
                    if (currentStatus == "clock") { state.LastSeen = previous; return currentStatus; }
                    if (nowSec > current.LastSeen)
                    {
                        current.LastSeen = nowSec;
                        Save(current);
                    }
                    state.LastSeen = Math.Max(state.LastSeen, nowSec);
                    return currentStatus;
                }
            }
            catch (Exception e)
            {
                if (!(e is IOException || e is UnauthorizedAccessException || e is CryptographicException)) throw;
                state.LastSeen = previous;
                return "clock"; // persistence errors block writes without turning a brief file race into an unhandled read failure
            }
        }
    }
}

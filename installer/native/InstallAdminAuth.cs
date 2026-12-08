using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Text;
using System.Windows.Forms;

internal static class InstallAdminAuth
{
    private const string FileName = "install-admin.sid";
    private const int UsernameCapacity = 514;
    private const int PasswordCapacity = 257;
    private const int Cancelled = 1223;
    private const int LogonTypeNetwork = 3;
    private const int DefaultLogonProvider = 0;
    private const int PromptFlags = 0x40000 | 0x80 | 0x2; // Generic prompt, always display, never persist.

    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    private struct CredUiInfo
    {
        internal int Size;
        internal IntPtr Parent;
        internal string Message;
        internal string Caption;
        internal IntPtr Banner;
    }

    [DllImport("credui.dll", CharSet = CharSet.Unicode, ExactSpelling = true)]
    private static extern int CredUIPromptForCredentialsW(
        ref CredUiInfo ui, string target, IntPtr reserved, int authError,
        StringBuilder username, int usernameCapacity, IntPtr password, int passwordCapacity,
        [MarshalAs(UnmanagedType.Bool)] ref bool save, int flags);

    [DllImport("advapi32.dll", CharSet = CharSet.Unicode, ExactSpelling = true, SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool LogonUserW(string username, string domain, IntPtr password, int logonType,
        int provider, out IntPtr token);

    [DllImport("kernel32.dll", ExactSpelling = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool CloseHandle(IntPtr handle);

    private static string CurrentSid()
    {
        using (var identity = WindowsIdentity.GetCurrent())
            return identity.User.Value;
    }

    private static string BindingPath(string dataDir)
    {
        return Path.Combine(Path.GetFullPath(dataDir), FileName);
    }

    private static byte[] Entropy(string path)
    {
        return Encoding.UTF8.GetBytes("com.hakgroup.xuathang/install-admin/v1/" + path.ToUpperInvariant());
    }

    private static void EnrollSid(string path, string sid)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        var record = ProtectedData.Protect(Encoding.UTF8.GetBytes(sid), Entropy(path), DataProtectionScope.CurrentUser);
        string staged = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            using (var stream = new FileStream(staged, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                stream.Write(record, 0, record.Length);
                stream.Flush(true);
            }
            File.Move(staged, path); // Create only. Enrollment never resets or replaces an existing binding.
        }
        finally
        {
            if (File.Exists(staged)) File.Delete(staged);
        }
    }

    private static string ReadSid(string path)
    {
        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
            throw new InvalidDataException("Install Admin binding cannot be a reparse point.");
        byte[] record;
        using (var input = File.OpenRead(path))
        {
            if (input.Length < 1 || input.Length > 65536) throw new InvalidDataException("Invalid Install Admin binding.");
            using (var reader = new BinaryReader(input)) record = reader.ReadBytes((int)input.Length);
        }
        var plain = ProtectedData.Unprotect(record, Entropy(path), DataProtectionScope.CurrentUser);
        try
        {
            return new SecurityIdentifier(Encoding.UTF8.GetString(plain)).Value;
        }
        finally
        {
            Array.Clear(plain, 0, plain.Length);
        }
    }

    private static bool Prompt(string expectedSid)
    {
        if (!String.Equals(CurrentSid(), expectedSid, StringComparison.Ordinal)) return false;
        string accountName;
        using (var identity = WindowsIdentity.GetCurrent()) accountName = identity.Name;
        var username = new StringBuilder(accountName, UsernameCapacity);
        var ui = new CredUiInfo
        {
            Size = Marshal.SizeOf(typeof(CredUiInfo)),
            Caption = "HAK · Xác thực quản trị bản cài",
            Message = "Nhập thông tin xác thực của tài khoản Windows được đăng ký cho bản cài này."
        };
        IntPtr password = Marshal.AllocHGlobal(PasswordCapacity * sizeof(char));
        try
        {
            ClearPassword(password);
            bool save = false;
            int result = CredUIPromptForCredentialsW(ref ui, "HAK_XUATHANG/InstallAdmin", IntPtr.Zero, 0,
                username, UsernameCapacity, password, PasswordCapacity, ref save, PromptFlags);
            if (result == Cancelled) return false;
            if (result != 0) throw new InvalidOperationException("Windows credential prompt failed.");
            if (Marshal.ReadInt16(password) == 0) return false;
            string account = username.ToString();
            int separator = account.IndexOf('\\');
            string domain = separator < 0 ? null : account.Substring(0, separator);
            string name = separator < 0 ? account : account.Substring(separator + 1);
            // An unqualified Windows account name is local; UPNs must pass a null domain.
            if (domain == null && name.IndexOf('@') < 0) domain = ".";
            IntPtr token;
            if (!LogonUserW(name, domain, password, LogonTypeNetwork, DefaultLogonProvider, out token)) return false;
            try
            {
                using (var identity = new WindowsIdentity(token))
                    return String.Equals(identity.User.Value, expectedSid, StringComparison.Ordinal) &&
                        String.Equals(CurrentSid(), expectedSid, StringComparison.Ordinal);
            }
            finally
            {
                CloseHandle(token);
            }
        }
        finally
        {
            ClearPassword(password);
            Marshal.FreeHGlobal(password);
        }
    }

    private static void ClearPassword(IntPtr password)
    {
        for (int i = 0; i < PasswordCapacity; i++) Marshal.WriteInt16(password, i * sizeof(char), 0);
    }

    internal static int RunInteractive(string dataDir, bool enroll)
    {
        try
        {
            string path = BindingPath(dataDir);
            if (enroll)
            {
                if (File.Exists(path))
                {
                    Warn("Bản cài đã có tài khoản quản trị Windows.");
                    return 1;
                }
                if (MessageBox.Show(
                        "Đăng ký tài khoản Windows hiện tại để xác thực các thao tác quản trị bản cài?",
                        "HAK · Đăng ký quản trị bản cài", MessageBoxButtons.YesNo, MessageBoxIcon.Question,
                        MessageBoxDefaultButton.Button2) != DialogResult.Yes)
                    return 2;
            }
            string sid = enroll ? CurrentSid() : ReadSid(path);
            if (!Prompt(sid))
            {
                Warn("Không xác thực được tài khoản Windows đã chỉ định.");
                return 2;
            }
            if (enroll) EnrollSid(path, sid);
            return 0;
        }
        catch (Exception)
        {
            Warn("Không đọc hoặc lưu được danh tính quản trị bản cài. Hãy kiểm tra hồ sơ Windows và thư mục dữ liệu HAK.");
            return 1;
        }
    }

    private static void Warn(string message)
    {
        MessageBox.Show(message, "HAK · Quản trị bản cài", MessageBoxButtons.OK, MessageBoxIcon.Warning);
    }

    internal static bool SelfTest()
    {
        string dir = Path.Combine(Path.GetTempPath(), "hak-install-admin-" + Guid.NewGuid().ToString("N"));
        string path = BindingPath(dir);
        string sid = CurrentSid();
        try
        {
            var other = sid == "S-1-5-18" ? "S-1-5-19" : "S-1-5-18";
            if (Prompt(other)) return false;
            EnrollSid(path, sid);
            if (ReadSid(path) != sid) return false;
            try { EnrollSid(path, sid); return false; }
            catch (IOException) {}
            if (ReadSid(path) != sid) return false;
            string copied = Path.Combine(dir, "copy.sid");
            File.Copy(path, copied);
            try { ReadSid(copied); return false; }
            catch (CryptographicException) {}
            File.WriteAllBytes(path, new byte[] { 1, 2, 3 });
            try { ReadSid(path); return false; }
            catch (CryptographicException) {}
            return true;
        }
        finally
        {
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
        }
    }
}

using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("轨绘")]
[assembly: AssemblyProduct("轨绘")]
[assembly: AssemblyCompany("GPDdev")]
[assembly: AssemblyVersion("1.2.0.0")]

internal sealed class EditorWindow : Form
{
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("shell32.dll", CharSet=CharSet.Unicode)]
    static extern int SetCurrentProcessExplicitAppUserModelID(string appID);

    readonly Uri home;
    readonly WebView2 view = new WebView2();
    readonly int debugPort;
    readonly Process owner;
    bool checking, approved;
    FormWindowState previousState;
    Rectangle previousBounds;

    [STAThread]
    static int Main(string[] args)
    {
        try
        {
            SetProcessDPIAware();
            SetCurrentProcessExplicitAppUserModelID("GPDdev.GuiHui");
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var window = new EditorWindow(args)) Application.Run(window);
            return 0;
        }
        catch (Exception error)
        {
            MessageBox.Show("独立窗口启动失败。\n" + error.Message, "轨绘",
                            MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }

    EditorWindow(string[] args)
    {
        home = new Uri(args[0]);
        Text = args[1];
        debugPort = Int32.Parse(args[3]);
        owner = Process.GetProcessById(Int32.Parse(args[4]));
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.FromPoint(Cursor.Position).WorkingArea;
        // WebView2 sizes content in logical CSS pixels, while Forms uses physical pixels.
        float scale;
        using (var dc = Graphics.FromHwnd(IntPtr.Zero)) scale = Math.Max(1f, dc.DpiX / 96f);
        MinimumSize = new Size(Math.Min((int)(980 * scale), area.Width), Math.Min((int)(620 * scale), area.Height));
        Size = new Size(Math.Min((int)(1500 * scale), area.Width * 93 / 100),
                        Math.Min((int)(950 * scale), area.Height * 93 / 100));
        if (area.Width / scale < 1550 || area.Height / scale < 920)
            WindowState = FormWindowState.Maximized;
        BackColor = Color.FromArgb(247, 249, 248);
        view.DefaultBackgroundColor = BackColor;
        var props = new CoreWebView2CreationProperties();
        props.UserDataFolder = args[2];
        if (debugPort >= 1024 && debugPort <= 65535)
            props.AdditionalBrowserArguments = "--remote-debugging-address=127.0.0.1 --remote-debugging-port=" + debugPort;
        view.CreationProperties = props;
        view.Dock = DockStyle.Fill;
        Controls.Add(view);
        FormClosing += BeforeClose;
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        try
        {
            owner.Exited += (s, a) => {
                if (IsHandleCreated && !IsDisposed)
                    BeginInvoke((Action)(() => { approved = true; Close(); }));
            };
            owner.EnableRaisingEvents = true;
            await view.EnsureCoreWebView2Async(null);
            if (IsDisposed) return;
            var core = view.CoreWebView2;
            var settings = core.Settings;
            settings.AreHostObjectsAllowed = false;
            settings.IsWebMessageEnabled = false;
            settings.IsStatusBarEnabled = false;
            settings.IsPasswordAutosaveEnabled = false;
            settings.IsGeneralAutofillEnabled = false;
            settings.IsZoomControlEnabled = false;
            settings.IsSwipeNavigationEnabled = false;
            settings.AreBrowserAcceleratorKeysEnabled = false;
            settings.AreDefaultContextMenusEnabled = false;
            settings.AreDevToolsEnabled = debugPort > 0;
            view.AllowExternalDrop = false;
            core.NavigationStarting += (s, args) => {
                Uri target;
                if (!Uri.TryCreate(args.Uri, UriKind.Absolute, out target) ||
                    target.GetLeftPart(UriPartial.Authority) != home.GetLeftPart(UriPartial.Authority) ||
                    (target.AbsolutePath != "/" && !target.AbsolutePath.StartsWith("/api/download/")))
                    args.Cancel = true;
            };
            core.NewWindowRequested += (s, args) => {
                args.Handled = true;
                Uri target;
                if (!args.IsUserInitiated || !Uri.TryCreate(args.Uri, UriKind.Absolute, out target) ||
                    target.Scheme != "https") return;
                try { Process.Start(new ProcessStartInfo(target.AbsoluteUri) { UseShellExecute = true }); }
                catch { MessageBox.Show(this, "无法打开外部链接。", Text); }
            };
            core.DownloadStarting += SaveDownload;
            core.ContainsFullScreenElementChanged += (s, args) => FullScreen(core.ContainsFullScreenElement);
            core.WindowCloseRequested += (s, args) => BeginInvoke((Action)Close);
            core.Navigate(home.AbsoluteUri);
        }
        catch (Exception error)
        {
            if (IsDisposed) return;
            const string info = "无法初始化桌面窗口。请检查 Microsoft Edge WebView2 运行时是否已安装。\n\n";
            if (MessageBox.Show(this, info + error.Message + "\n\n是否打开微软官方下载页？", "轨绘",
                    MessageBoxButtons.YesNo, MessageBoxIcon.Error) == DialogResult.Yes)
            {
                try { Process.Start("https://developer.microsoft.com/microsoft-edge/webview2/"); }
                catch { /* The user can install the runtime independently. */ }
            }
            approved = true;
            Close();
        }
    }

    void FullScreen(bool active)
    {
        if (active)
        {
            previousState = WindowState;
            previousBounds = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
            var screen = Screen.FromControl(this);
            WindowState = FormWindowState.Normal;
            FormBorderStyle = FormBorderStyle.None;
            Bounds = screen.Bounds;
        }
        else
        {
            FormBorderStyle = FormBorderStyle.Sizable;
            Bounds = previousBounds;
            WindowState = previousState;
        }
    }

    // Do not open a modal dialog inside WebView2's COM event callback.
    void SaveDownload(object sender, CoreWebView2DownloadStartingEventArgs args)
    {
        string source = args.DownloadOperation.Uri;
        bool project = source.StartsWith("blob:" + home.AbsoluteUri, StringComparison.Ordinal);
        bool video = source.StartsWith(home.AbsoluteUri + "api/download/", StringComparison.Ordinal);
        args.Handled = true;
        if (!project && !video) { args.Cancel = true; return; }
        var deferral = args.GetDeferral();
        BeginInvoke((Action)(() => {
            try
            {
                using (var dialog = new SaveFileDialog())
                {
                    dialog.Title = project ? "另存轨绘工程" : "另存视频";
                    dialog.Filter = project ? "轨绘工程 (*.rail.json)|*.rail.json" : "MP4 视频 (*.mp4)|*.mp4";
                    dialog.FileName = Path.GetFileName(args.ResultFilePath);
                    dialog.DefaultExt = project ? "rail.json" : "mp4";
                    dialog.RestoreDirectory = true;
                    if (dialog.ShowDialog(this) == DialogResult.OK) args.ResultFilePath = dialog.FileName;
                    else args.Cancel = true;
                }
            }
            catch (Exception error)
            {
                args.Cancel = true;
                MessageBox.Show(this, "无法保存文件。\n" + error.Message, "轨绘");
            }
            finally { deferral.Complete(); }
        }));
    }

    async void BeforeClose(object sender, FormClosingEventArgs e)
    {
        // WM_CLOSE is sometimes classified as TaskManagerClosing even for a normal close.
        if (approved || view.CoreWebView2 == null || e.CloseReason == CloseReason.WindowsShutDown) return;
        e.Cancel = true;
        if (checking) return;
        checking = true;
        await Task.Yield();
        try
        {
            // Let a focused text input commit its latest edit before waiting on the draft.
            var probe = view.ExecuteScriptAsync(@"(() => {
                if ((typeof rendering !== 'undefined' && rendering) ||
                    document.querySelector('dialog[open] #renderView')) return 'render';
                if (document.activeElement) document.activeElement.blur();
                if (typeof dirty !== 'undefined' && dirty && typeof storeProject === 'function') storeProject();
                return document.querySelector('#saveState')?.textContent || '';
            })()");
            string state = await Task.WhenAny(probe, Task.Delay(2000)) == probe ? probe.Result : "timeout";
            for (int i = 0; i < 25 && state.Contains("正在保存"); i++)
            {
                await Task.Delay(80);
                state = await view.ExecuteScriptAsync("document.querySelector('#saveState')?.textContent || ''");
            }
            bool busy = state == "\"render\"";
            if (busy || state.Contains("正在保存") || state.Contains("保存失败") || state.Contains("请手动另存") || state == "timeout")
            {
                string question = busy ? "视频正在合成。要取消本次合成并关闭轨绘吗？" :
                    "尚未确认草稿保存成功。要直接退出吗？";
                if (MessageBox.Show(this, question, "轨绘", MessageBoxButtons.YesNo,
                    MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            }
        }
        catch (Exception)
        {
            if (IsDisposed || MessageBox.Show(this, "编辑器暂时没有响应。要退出吗？", "轨绘",
                MessageBoxButtons.YesNo, MessageBoxIcon.Warning) != DialogResult.Yes) return;
        }
        finally { checking = false; }
        approved = true;
        Close();
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing && owner != null) owner.Dispose();
        base.Dispose(disposing);
    }
}

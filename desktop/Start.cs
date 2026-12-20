using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Threading;
using System.Windows.Forms;

class Studio {
    const string Url="http://127.0.0.1:4318/";
    static readonly string Root=AppDomain.CurrentDomain.BaseDirectory;
    static bool Running() {
        try {
            var req=(HttpWebRequest)WebRequest.Create(Url);
            req.Proxy=null; req.Timeout=750; req.ReadWriteTimeout=750; req.AllowAutoRedirect=false;
            using(var response=req.GetResponse())
            using(var reader=new StreamReader(response.GetResponseStream()))
                return reader.ReadToEnd().Contains("<title>AI Studios");
        } catch(WebException) { return false; }
    }
    static string Opera() {
        foreach(var folder in new[]{Environment.SpecialFolder.LocalApplicationData,Environment.SpecialFolder.ProgramFiles,Environment.SpecialFolder.ProgramFilesX86}) {
            foreach(var file in new[]{"Programs/Opera GX/opera.exe","Opera GX/opera.exe","Programs/Opera GX/launcher.exe"}) {
                var path=Path.Combine(Environment.GetFolderPath(folder),file);
                if(File.Exists(path))return path;
            }
        }
        return null;
    }
    [STAThread] static int Main(string[] args) {
        try {
            if(!Running()){
                string node=Path.Combine(Root,"runtime","node.exe");
                if(!File.Exists(node))node="node.exe";
                var start=new ProcessStartInfo(node,"desktop/supervisor.mjs"+(File.Exists(Path.Combine(Root,"data","dev.flag"))?" --dev":""));
                start.WorkingDirectory=Root;
                start.UseShellExecute=false;
                start.CreateNoWindow=true;
                using(var server=Process.Start(start)){
                    for(int i=0;i<60&&!Running();i++){
                        if(server.HasExited)break;
                        Thread.Sleep(125);
                    }
                }
                if(!Running())throw new Exception("Lokaler Server nicht erreichbar. Bitte Start.cmd zur Diagnose ausführen und Port 4318 prüfen.");
            }
            if(Array.IndexOf(args,"--check")>=0)return 0;
            var browser=Opera();
            if(browser!=null)Process.Start(new ProcessStartInfo(browser,Url){UseShellExecute=true});
            else Process.Start(new ProcessStartInfo(Url){UseShellExecute=true});
            return 0;
        }catch(Exception e){
            if(Array.IndexOf(args,"--check")<0)MessageBox.Show(e.Message,"AI Studios",MessageBoxButtons.OK,MessageBoxIcon.Error);
            return 1;
        }
    }
}

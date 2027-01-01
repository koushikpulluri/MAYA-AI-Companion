using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Security.Cryptography;
using System.Windows.Forms;
using Microsoft.Win32;
[assembly:AssemblyProduct("MAYA")]
[assembly:AssemblyVersion("8.7.1.0")]
class Setup {
 const string key=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\MAYA.Desktop";
 static readonly string root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Programs","MAYA");
 static readonly string exe=Path.Combine(root,"MAYA.exe");
 static readonly string remove=Path.Combine(root,"Uninstall.exe");
 static readonly Assembly self=Assembly.GetExecutingAssembly();
 static readonly string[] links={Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),"MAYA.lnk"),
  Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),"MAYA.lnk")};
 static string[] Files(){
  using(var reader=new StreamReader(self.GetManifestResourceStream("files")))return reader.ReadToEnd().Split('\n');
 }
 static string Inside(string dir,string name){
  string p=Path.GetFullPath(Path.Combine(dir,name));
  if(!p.StartsWith(dir+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new IOException("Bad package path");
  for(string d=p;d!=null;d=Path.GetDirectoryName(d)){
   if((File.Exists(d)||Directory.Exists(d))&&(File.GetAttributes(d)&FileAttributes.ReparsePoint)!=0)throw new IOException("Unexpected link: "+d);
   if(d==dir)break;
  }
  return p;
 }
 static void CheckClosed(){
  if(Process.GetProcessesByName("MAYA").Length>0)throw new IOException("Quit MAYA including its tray icon, then try again.");
 }
 static dynamic Shell(string name){return Activator.CreateInstance(Type.GetTypeFromProgID(name));}
 static void Shortcuts(bool create){
  dynamic shell=Shell("WScript.Shell");
  foreach(var path in links){
   dynamic link=shell.CreateShortcut(path);
   if(File.Exists(path)&&!String.Equals((string)link.TargetPath,exe,StringComparison.OrdinalIgnoreCase))continue;
   if(!create){File.Delete(path);continue;}
   link.TargetPath=exe;link.WorkingDirectory=root;
   link.IconLocation=Path.Combine(root,@"resources\app\dist\avatar1.ico")+",0";
   link.Save();
  }
 }
#if REMOVE
 static void Uninstall(){
  if(MessageBox.Show("Remove MAYA? Local profiles, memories and preferences will be kept.","MAYA",MessageBoxButtons.YesNo,MessageBoxIcon.Question,MessageBoxDefaultButton.Button2)!=DialogResult.Yes)return;
  CheckClosed();
  if(!String.Equals(Registry.GetValue(@"HKEY_CURRENT_USER\"+key,"InstallLocation","") as string,root,StringComparison.OrdinalIgnoreCase))throw new IOException("MAYA installation record missing.");
  dynamic service=Shell("Schedule.Service");service.Connect();
  dynamic folder=service.GetFolder(@"\");
  string name="MAYA-Launch-"+System.Security.Principal.WindowsIdentity.GetCurrent().User.Value;
  foreach(dynamic task in folder.GetTasks(1)){
   if(task.Name==name&&task.Definition.RegistrationInfo.Description=="MAYA Desktop sign-in and unlock v1"&&
    String.Equals((string)task.Definition.Actions.Item(1).Path,exe,StringComparison.OrdinalIgnoreCase)){folder.DeleteTask(name,0);break;}
  }
  Shortcuts(false);
  foreach(string line in Files())File.Delete(Inside(root,line.Substring(65)));
  File.Delete(Inside(root,"Uninstall.exe"));
  foreach(string dir in Files().Select(l=>Path.GetDirectoryName(Inside(root,l.Substring(65)))).Distinct().OrderByDescending(d=>d.Length)){
   for(string d=dir;d!=null&&d.Length>=root.Length;d=Path.GetDirectoryName(d)){
    if(!Directory.Exists(d)||Directory.EnumerateFileSystemEntries(d).Any())break;
    Directory.Delete(d);
   }
  }
  Registry.CurrentUser.DeleteSubKey(key,false);
  MessageBox.Show("MAYA was removed. Your local profile was kept.","MAYA");
 }
#else
 static void Extract(string dir){
  var expected=Files().ToDictionary(l=>l.Substring(65),l=>l.Substring(0,64),StringComparer.OrdinalIgnoreCase);
  using(var source=self.GetManifestResourceStream("payload"))
  using(var archive=new ZipArchive(source,ZipArchiveMode.Read))
  using(var sha=SHA256.Create()){
   foreach(var entry in archive.Entries){
    string name=entry.FullName.Replace('/','\\');
    if(!expected.ContainsKey(name))throw new IOException("Unexpected file "+name);
    string path=Inside(dir,name);
    Directory.CreateDirectory(Path.GetDirectoryName(path));
    entry.ExtractToFile(path);
    using(var stream=File.OpenRead(path)){
     if(BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","").ToLowerInvariant()!=expected[name])throw new IOException("Damaged file "+name);
    }
    expected.Remove(name);
   }
  }
  if(expected.Count!=0)throw new IOException("Incomplete package");
 }
 static void Install(bool verify){
  if(!verify){
   if(MessageBox.Show("Install MAYA 8.7.1 Beta for this user?\n\n"+root+"\n\nCreates desktop and Start menu shortcuts. Existing personal data stays on this PC.","MAYA",MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
   CheckClosed();
   if(Directory.Exists(root))throw new IOException("Uninstall the previous copy first. If this folder contains other files, move them before installing.");
  }
  string tmp=verify?Path.GetTempPath():Path.GetDirectoryName(root);
  string dir=Path.Combine(tmp,"MAYA-"+Guid.NewGuid().ToString("N"));
  Directory.CreateDirectory(dir);
  try{
   Extract(dir);
   if(verify)return;
   Directory.Move(dir,root);
   try{
    using(var k=Registry.CurrentUser.CreateSubKey(key)){
     k.SetValue("DisplayName","MAYA");k.SetValue("DisplayVersion","8.7.1 Beta");
     k.SetValue("InstallLocation",root);k.SetValue("DisplayIcon",Path.Combine(root,@"resources\app\dist\avatar1.ico"));
     k.SetValue("UninstallString","\""+remove+"\"");
    }
    Shortcuts(true);
   }catch{
    try{Shortcuts(false);}catch{}
    Registry.CurrentUser.DeleteSubKey(key,false);
    Directory.Move(root,dir);throw;
   }
   MessageBox.Show("Installed. Open MAYA from the Start menu or desktop.","MAYA");
  }finally{if(Directory.Exists(dir))Directory.Delete(dir,true);}
 }
#endif
 [STAThread] static int Main(string[] args){
  bool verify=args.SequenceEqual(new[]{"--verify"});
  try{
#if REMOVE
   if(String.Equals(self.Location,remove,StringComparison.OrdinalIgnoreCase)){
    string helper=Path.Combine(Path.GetTempPath(),"MAYA-remove-"+Guid.NewGuid().ToString("N")+".exe");
    File.Copy(remove,helper);
    Process.Start(helper);return 0;
   }
   Uninstall();
#else
   if(args.Length!=0&&!verify)return 2;
   Install(verify);
#endif
   return 0;
  }catch(Exception e){
   if(verify)Console.Error.WriteLine(e.ToString());else MessageBox.Show(e.Message,"MAYA setup",MessageBoxButtons.OK,MessageBoxIcon.Error);
   return 1;
  }
 }
}

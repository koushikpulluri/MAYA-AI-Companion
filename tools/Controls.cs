using System;
using System.Runtime.InteropServices;
[ComImport,Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerator{}
[ComImport,Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface Devices{void Skip();void Get(int flow,int role,out Device device);}
[ComImport,Guid("D666063F-1587-4E43-81F1-B948E807363F"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface Device{void Activate(ref Guid id,int ctx,IntPtr args,[MarshalAs(UnmanagedType.IUnknown)]out object endpoint);}
[ComImport,Guid("5CDF2C82-841E-4546-9722-0CF74078229A"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface Endpoint{
void A();void B();void C();void D();void Set(float n,ref Guid g);void E();void Read(out float v);
void F();void G();void H();void I();void Mute([MarshalAs(UnmanagedType.Bool)]bool m,ref Guid g);void Check(out int m);}
public class Controls {
[DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
[StructLayout(LayoutKind.Sequential)] struct Point{public int x,y;}
[DllImport("user32.dll")] static extern bool SetCursorPos(int x,int y);
[DllImport("user32.dll")] static extern bool GetCursorPos(out Point p);
[DllImport("user32.dll")] static extern IntPtr WindowFromPoint(Point p);
[DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr p,uint flags);
[DllImport("user32.dll")] static extern void mouse_event(uint flags,int x,int y,int data,UIntPtr extra);
static void Mouse(uint flags,int delta=0){mouse_event(flags,0,0,delta,UIntPtr.Zero);}
static void Move(IntPtr win,int x,int y){
 Point p;if(!GetCursorPos(out p))throw new Exception("Pointer unavailable");
 Point expected=p;
 for(int n=1;n<=18;n++){
  Point actual;
  if(!GetCursorPos(out actual)||Math.Abs(actual.x-expected.x)>4||Math.Abs(actual.y-expected.y)>4)throw new Exception("Mouse moved");
  if(GetForegroundWindow()!=win)throw new Exception("Focus denied");
  expected.x=p.x+(x-p.x)*n/18;expected.y=p.y+(y-p.y)*n/18;
  if(!SetCursorPos(expected.x,expected.y))throw new Exception("Focus denied");
  System.Threading.Thread.Sleep(10);
 }
 Point q;GetCursorPos(out q);
 if(Math.Abs(q.x-x)>3||Math.Abs(q.y-y)>3||GetAncestor(WindowFromPoint(q),2)!=win)throw new Exception("Focus denied");
}
public static void Aim(int x,int y){
 Point a,b;
 if(!GetCursorPos(out a))throw new Exception("Pointer unavailable");
 Console.Error.WriteLine("maya-point "+x+" "+y);
 for(int i=0;i<10;i++){
  System.Threading.Thread.Sleep(30);
  if(!GetCursorPos(out b)||Math.Abs(a.x-b.x)>5||Math.Abs(a.y-b.y)>5)throw new Exception("Mouse moved");
 }
}
public static void Pointer(IntPtr win,string action,int x,int y,int x2,int y2){
 Move(win,x,y);
 if(action=="point")return;
 if(action=="left"||action=="right"){Mouse(4096,action=="left"?-360:360);return;}
 if(action=="up"||action=="down"){Mouse(2048,action=="up"?360:-360);return;}
 if(action=="rightClick"){Mouse(8);Mouse(16);return;}
 if(action=="drag"){Mouse(2);try{Move(win,x2,y2);}finally{Mouse(4);}return;}
 if(action!="click"&&action!="doubleClick")throw new Exception("Unsupported");
 Mouse(2);Mouse(4);
 if(action=="doubleClick"&&GetForegroundWindow()==win){Mouse(2);Mouse(4);}
}

delegate bool EnumProc(IntPtr h,IntPtr p);
[DllImport("user32.dll")] static extern bool EnumWindows(EnumProc cb,IntPtr p);
[DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr h,EnumProc cb,IntPtr p);
[DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] public static extern bool IsWindow(IntPtr h);
[DllImport("user32.dll")] static extern int GetWindowTextLength(IntPtr h);
[DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h,out int id);
[DllImport("user32.dll")] static extern bool PostMessage(IntPtr h,uint msg,IntPtr w,IntPtr l);
static string Owner(IntPtr h){
 int id;GetWindowThreadProcessId(h,out id);
 try{using(var p=System.Diagnostics.Process.GetProcessById(id)){return p.ProcessName.ToLowerInvariant();}}catch{return "";}
}
static bool Matches(IntPtr h,string name){
 string process=Owner(h);
 if(name!="calculatorapp")return process==name;
 if(process=="calculatorapp"||process=="calculator"||process=="calc")return true;
 if(process!="applicationframehost")return false;
 bool found=false;
 EnumChildWindows(h,delegate(IntPtr child,IntPtr unused){
  var p=Owner(child);found=p=="calculatorapp"||p=="calculator";return !found;
 },IntPtr.Zero);
 return found;
}
public static IntPtr[] Windows(string name){
 var items=new System.Collections.Generic.List<IntPtr>();
 EnumWindows(delegate(IntPtr h,IntPtr unused){
  if(IsWindowVisible(h)&&GetWindowTextLength(h)>0&&Matches(h,name.ToLowerInvariant()))items.Add(h);
  return true;
 },IntPtr.Zero);
 return items.ToArray();
}
public static bool Close(IntPtr h,string name){
 return Matches(h,name.ToLowerInvariant())&&PostMessage(h,0x0010,IntPtr.Zero,IntPtr.Zero);
}
[DllImport("user32.dll")] public static extern bool ShowWindowAsync(IntPtr h,int mode);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern bool IsZoomed(IntPtr h);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern bool LockWorkStation();
public static bool Apply(string op,string value){
Device d;((Devices)new Enumerator()).Get(0,1,out d);
Guid id=typeof(Endpoint).GUID,g=Guid.Empty;object o;d.Activate(ref id,23,IntPtr.Zero,out o);var e=(Endpoint)o;
if(op=="volume"){float v=int.Parse(value)/100f,x;e.Set(v,ref g);e.Read(out x);return Math.Abs(v-x)<0.02;}
int m;e.Mute(op=="mute",ref g);e.Check(out m);return (m!=0)==(op=="mute");
}}

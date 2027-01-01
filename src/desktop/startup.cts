import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {join,dirname} from 'node:path';
import {app} from 'electron';

export function launchArgs(packaged:boolean,root:string){
 return (packaged?'':'"'+root+'" ')+'--maya-autostart';
}
// Current Windows identity only. No credentials, elevated rights or polling process.
export const taskScript=String.raw`
$ErrorActionPreference='Stop'
$service=New-Object -ComObject Schedule.Service
$service.Connect()
$folder=$service.GetFolder('\')
$user=[Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$name='MAYA-Launch-'+$user
$tag='MAYA Desktop sign-in and unlock v1'
$existing=$folder.GetTasks(1) | Where-Object {$_.Name -eq $name} | Select-Object -First 1
if($existing -and $existing.Definition.RegistrationInfo.Description -ne $tag){throw 'Task name conflict'}
if($env:MAYA_OP -eq 'disable'){
 if($existing){$folder.DeleteTask($name,0)}
 'off'
 exit
}
if($env:MAYA_OP -eq 'enable'){
 $t=$service.NewTask(0)
 $t.RegistrationInfo.Description=$tag
 $t.Principal.UserId=$user
 $t.Principal.LogonType=3
 $t.Principal.RunLevel=0
 $t.Settings.DisallowStartIfOnBatteries=$false
 $t.Settings.StopIfGoingOnBatteries=$false
 $t.Settings.ExecutionTimeLimit='PT0S'
 $t.Settings.MultipleInstances=2
 $logon=$t.Triggers.Create(9)
 $logon.UserId=$user
 $unlock=$t.Triggers.Create(11)
 $unlock.StateChange=8
 $unlock.UserId=$user
 $action=$t.Actions.Create(0)
 $action.Path=$env:MAYA_EXE
 $action.Arguments=$env:MAYA_ARGS
 $action.WorkingDirectory=$env:MAYA_DIR
 $existing=$folder.RegisterTaskDefinition($name,$t,6,$user,$null,3)
}
if($existing -and $existing.Enabled -and $existing.Definition.Actions.Item(1).Path -eq $env:MAYA_EXE -and $existing.Definition.Actions.Item(1).Arguments -eq $env:MAYA_ARGS){'on'}else{'off'}
`;
export async function startup(value?:boolean){
 if(process.platform!=='win32'||value!==undefined&&typeof value!=='boolean')throw Error('Windows required');
 const exe=join(process.env.SystemRoot||'C:\\Windows','System32','WindowsPowerShell','v1.0','powershell.exe');
 const {stdout}=await promisify(execFile)(exe,['-NoProfile','-NonInteractive','-EncodedCommand',Buffer.from(taskScript,'utf16le').toString('base64')],{
  windowsHide:true,timeout:15000,env:{...process.env,MAYA_OP:value===undefined?'status':value?'enable':'disable',MAYA_EXE:process.execPath,
   MAYA_DIR:app.isPackaged?dirname(process.execPath):app.getAppPath(),MAYA_ARGS:launchArgs(app.isPackaged,app.getAppPath())}
 });
 if(!/^(on|off)$/.test(stdout.trim()))throw Error('Unknown task state');
 return stdout.trim()==='on';
}

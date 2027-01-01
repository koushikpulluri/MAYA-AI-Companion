param([string]$pausePath)
function Wait-MayaSpeech {if($pausePath){while([IO.File]::Exists($pausePath)){Start-Sleep -Milliseconds 40}}}
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
$r=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::ReadLine()))|ConvertFrom-Json
$t=$r.target
if($r.action -eq 'discover'){
 Get-StartApps | Where-Object {$_.Name -and $_.AppID -match '^[a-zA-Z0-9._!{}() -]+$'} | Select-Object Name,AppID | ConvertTo-Json -Compress
 exit
}
if($r.action -eq 'brightness'){
 $d=Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods | Select-Object -First 1
 $null=Invoke-CimMethod -InputObject $d -MethodName WmiSetBrightness -Arguments @{Timeout=[uint32]1;Brightness=[byte]$t}
 Start-Sleep -Milliseconds 500
 if(!(Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness | Where-Object CurrentBrightness -eq ([byte]$t))){throw 'Brightness unverified'}
 'Brightness verified';exit
}
if($r.action -eq 'showDesktop'){(New-Object -ComObject Shell.Application).MinimizeAll();'Desktop requested';exit}
Add-Type -Path (Join-Path $PSScriptRoot 'Controls.cs')
Wait-MayaSpeech
if($r.action -in 'volume','mute','unmute'){
 if(![Controls]::Apply($r.action,$t)){throw 'Sound failed'}
 'Sound setting verified';exit
}
if($r.action -eq 'lock'){if(![Controls]::LockWorkStation()){throw 'Lock failed'};exit}
if($r.action -in 'gmailActive','draft','compose','mailEdit','reviewSend','videoResult','player','back','forward','scroll','guide','seek','speed','refresh'){
 & (Join-Path $PSScriptRoot 'browser.ps1') $r $pausePath
 exit
}
if($r.action -eq 'windowList'){
 $front=[Controls]::GetForegroundWindow()
 Get-Process|Where-Object {$_.MainWindowHandle -ne 0}|ForEach-Object {if($_.MainWindowHandle -eq $front){"Active: "+$_.ProcessName}else{$_.ProcessName}}
 exit
}
$names=@{'calc'='CalculatorApp';'chrome'='chrome';'visual studio code'='Code';'vs code'='Code';'vscode'='Code';'edge'='msedge';'file explorer'='explorer';'word'='WINWORD';'powerpoint'='POWERPNT';'calculator'='CalculatorApp';'google chrome'='chrome'}
$name=if($names.ContainsKey($t)){$names[$t]}else{$t}
$windows=[Controls]::Windows($name)
if($windows.Length -eq 0){throw 'No matching window'}
if($windows.Length -gt 1){throw 'More than one matching window'}
$h=$windows[0]
if($r.action -in 'inspect','annotate','click','point','rightClick','doubleClick','desktopScroll','drag','shortcut','officeText'){
 if($name -notin 'notepad','CalculatorApp','Code','WINWORD','EXCEL','POWERPNT','mspaint','arduino ide','UV4','MATLAB','explorer','vlc','msedge','chrome'){throw 'Unsupported desktop target'}
 Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
 $root=[Windows.Automation.AutomationElement]::FromHandle($h)
 if($r.action -notin 'inspect','annotate'){
  if([Controls]::IsIconic($h)){$null=[Controls]::ShowWindowAsync($h,9)}
  $null=[Controls]::SetForegroundWindow($h);Start-Sleep -Milliseconds 220
  if([Controls]::GetForegroundWindow() -ne $h){throw 'Focus denied'}
 }
 if($r.action -eq 'shortcut'){
  Add-Type -AssemblyName System.Windows.Forms
  $keys=@{find='^f';selectAll='^a';copy='^c';zoomIn='^{ADD}';zoomOut='^{SUBTRACT}';newTab='^t'}
  if(!$keys.ContainsKey($r.value) -or [Windows.Automation.AutomationElement]::FocusedElement.Current.IsPassword){throw 'Unsupported'}
  if([Controls]::GetForegroundWindow() -ne $h){throw 'Focus denied'}
  [Windows.Forms.SendKeys]::SendWait($keys[$r.value]);'Shortcut requested.';exit
 }
 if($r.action -eq 'desktopScroll'){
  $b=$root.Current.BoundingRectangle
  Wait-MayaSpeech
 [Controls]::Pointer($h,$r.value,($b.X+$b.Width/2),($b.Y+$b.Height/2),0,0)
  'Scroll requested.';exit
 }
 if($r.action -eq 'officeText'){
  $field=[Windows.Automation.AutomationElement]::FocusedElement
  if($field.Current.IsPassword -or $field.Current.ProcessId -ne $root.Current.ProcessId -or $field.Current.ControlType.ProgrammaticName -notin 'ControlType.Document','ControlType.Edit','ControlType.DataItem'){throw 'Ambiguous editor'}
  $vp=$field.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
  if($vp.Current.Value -or $vp.Current.IsReadOnly){throw 'Not empty'}
  $vp.SetValue($r.value)
  if($vp.Current.Value.Trim() -ne $r.value.Trim()){throw 'Text unverified'}
  'Text verified.';exit
 }
 function Get-MayaControls {
  $root.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition)|Where-Object {
   !$_.Current.IsOffscreen -and !$_.Current.IsPassword -and $_.Current.IsEnabled -and $_.Current.ControlType.ProgrammaticName -in 'ControlType.Button','ControlType.MenuItem','ControlType.TabItem','ControlType.ListItem','ControlType.CheckBox','ControlType.Hyperlink'
  }
 }
 if($r.action -eq 'inspect'){
  $items=@(Get-MayaControls|ForEach-Object {$_.Current.Name}|Where-Object {$_ -and $_.Length -lt 80}|Select-Object -First 24)
  "$name visible controls: "+($items -join ', ');exit
 }
 for($attempt=0;$attempt -le 3;$attempt++){
  $items=@(Get-MayaControls)
  $found=@($items|Where-Object {$_.Current.Name -eq $r.value})
  if($name -eq 'CalculatorApp'){
    $digits=@('zero','one','two','three','four','five','six','seven','eight','nine')
    $label=($r.value -replace '(?i) button$','').Trim().ToLowerInvariant()
    $digit=if($label -match '^[0-9]$'){[int]$label}else{[array]::IndexOf($digits,$label)}
    if($digit -ge 0){$found=@($items|Where-Object {$_.Current.AutomationId -eq "num${digit}Button" -or $_.Current.Name -in "$digit",$digits[$digit]})}
  }
  if($found.Count -ne 0 -or $attempt -eq 3){break}
  Start-Sleep -Milliseconds (200*($attempt+1))
 }
 if(!$found.Count -and $name -eq 'CalculatorApp' -and $r.action -eq 'annotate' -and $digit -ge 0){
   . (Join-Path $PSScriptRoot 'ocr.ps1')
   Get-MayaCalcHighlight $h $root.Current.BoundingRectangle $digit
   exit
 }
 if($found.Count -ne 1){throw 'No unique match'}
 $box=$found[0].Current.BoundingRectangle
 if($box.Width -lt 1 -or $box.Height -lt 1){throw 'No unique match'}
 if($r.action -eq 'annotate'){
  @{x=[int]$box.X;y=[int]$box.Y;width=[int]$box.Width;height=[int]$box.Height}|ConvertTo-Json -Compress;exit
 }
 $x2=0;$y2=0
 if($r.action -eq 'drag'){
  $dest=@($items|Where-Object {$_.Current.Name -eq $r.body -and $_.Current.ControlType.ProgrammaticName -eq 'ControlType.TabItem'})
  if($dest.Count -ne 1 -or $found[0].Current.ControlType.ProgrammaticName -ne 'ControlType.TabItem'){throw 'No unique match'}
  $b=$dest[0].Current.BoundingRectangle;$x2=$b.X+$b.Width/2;$y2=$b.Y+$b.Height/2
 }
 $current=$found[0].Current.BoundingRectangle
 if(!$current.Equals($box)){throw 'No unique match'}
 Wait-MayaSpeech
 [Controls]::Aim(($box.X+$box.Width/2),($box.Y+$box.Height/2))
 Wait-MayaSpeech
 if(!$found[0].Current.BoundingRectangle.Equals($box)){throw 'No unique match'}
 if($r.action -eq 'point'){Start-Sleep -Milliseconds 650;'Pointed.';exit}
 $invoke=$null
 if($r.action -eq 'click' -and $found[0].TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern,[ref]$invoke)){
  if([Controls]::GetForegroundWindow() -ne $h){throw 'Focus denied'}
  $invoke.Invoke();'Control invoked.';exit
 }
 [Controls]::Pointer($h,$r.action,($box.X+$box.Width/2),($box.Y+$box.Height/2),$x2,$y2)
 'Pointer action requested.';exit
}

Wait-MayaSpeech
switch($r.action){
 'close' {
   if($name -notin 'CalculatorApp','notepad','Code','chrome','msedge','mspaint','WINWORD','EXCEL','POWERPNT','Spotify','arduino ide'){throw 'Windows declined close'}
   if(![Controls]::Close($h,$name)){throw 'Windows declined close'}
   for($i=0;$i -lt 25 -and [Controls]::IsWindow($h);$i++){Start-Sleep -Milliseconds 100}
   if([Controls]::IsWindow($h)){throw 'Close requested but window is still open'}
 }
 'minimize' {$null=[Controls]::ShowWindowAsync($h,6);Start-Sleep -Milliseconds 350;if(![Controls]::IsIconic($h)){throw 'Minimize failed'}}
 'maximize' {$null=[Controls]::ShowWindowAsync($h,3);Start-Sleep -Milliseconds 350;if(![Controls]::IsZoomed($h)){throw 'Maximize failed'}}
 'focus' {if([Controls]::IsIconic($h)){$null=[Controls]::ShowWindowAsync($h,9)};$null=[Controls]::SetForegroundWindow($h);Start-Sleep -Milliseconds 300;if([Controls]::GetForegroundWindow() -ne $h){throw 'Focus denied'}}
 default {
  if($name -ne 'notepad'){throw 'Only Notepad supported'}
  Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
  $root=[Windows.Automation.AutomationElement]::FromHandle($h)
  $els=$root.FindAll([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.Condition]::TrueCondition)
  if($r.action -eq 'type'){
   $docs=@($els|Where-Object {$_.Current.ControlType.ProgrammaticName -in 'ControlType.Document','ControlType.Edit' -and !$_.Current.IsPassword -and !$_.Current.IsOffscreen})
   if($docs.Count -ne 1){throw 'Ambiguous editor'}
   $box=$docs[0].Current.BoundingRectangle
   [Controls]::Aim(($box.X+$box.Width/2),($box.Y+$box.Height/2))
   Wait-MayaSpeech
   $editor=$docs[0]
   $v=$null
   if($editor.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$v) -and !$v.Current.IsReadOnly){
    if($v.Current.Value.Length){throw 'Not empty'}
    $v.SetValue($r.value)
    $actual=$v.Current.Value
   }else{
    $range=$editor.GetCurrentPattern([Windows.Automation.TextPattern]::Pattern)
    if($range.DocumentRange.GetText(-1).TrimEnd([char]13,[char]10)){throw 'Not empty'}
    Add-Type -AssemblyName System.Windows.Forms
    $null=[Controls]::SetForegroundWindow($h)
    $editor.SetFocus()
    foreach($ch in $r.value.Replace("`r",'').ToCharArray()){
     Wait-MayaSpeech
     if([Controls]::GetForegroundWindow() -ne $h -or !$editor.Current.HasKeyboardFocus){throw 'Focus denied'}
     $key=if($ch -eq "`n"){'{ENTER}'}elseif('+^%~()[]{}'.Contains([string]$ch)){'{'+$ch+'}'}elseif([char]::IsControl($ch)){throw 'Text unverified'}else{[string]$ch}
     [Windows.Forms.SendKeys]::SendWait($key)
    }
    $actual=$range.DocumentRange.GetText(-1)
   }
   if($actual.Replace("`r",'').TrimEnd([char]10) -cne $r.value.Replace("`r",'').TrimEnd([char]10)){throw 'Text unverified'}
   'Text verified.';exit
  }elseif($r.action -eq 'clickControl' -and $r.value -in 'New tab','Find','Zoom in','Zoom out'){
   $found=@($els|Where-Object {$_.Current.Name -eq $r.value -and !$_.Current.IsOffscreen})
   if($found.Count -ne 1){throw 'No unique match'}
   $found[0].GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
  }else{throw 'Unsupported'}
 }
}
'Windows action completed'

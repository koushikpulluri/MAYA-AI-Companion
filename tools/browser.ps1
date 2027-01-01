param($step,$pausePath)
function Wait-MayaSpeech {if($pausePath){while([IO.File]::Exists($pausePath)){Start-Sleep -Milliseconds 40}}}
Wait-MayaSpeech
# Bound to the selected tab in one visible Chrome window. Never submit mail.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes,System.Windows.Forms
$windows=[Controls]::Windows('chrome')
$action=$step.action
$mail=$action -in 'compose','draft','mailEdit','reviewSend','gmailActive'
if($windows.Length -gt 1 -and $windows -contains [Controls]::GetForegroundWindow()){$windows=@([Controls]::GetForegroundWindow())}
if($windows.Length -gt 1){
 # No Chrome window has focus. Only use a unique visible tab for the requested service.
 $expected=if($mail){'^https://mail\.google\.com/mail/'}elseif($action -in 'videoResult','player','speed','seek'){'^https://(www\.)?youtube\.com/'}else{''}
 if($expected){
  $matchesBySite=@(foreach($candidate in $windows){
   try{
    $browser=[Windows.Automation.AutomationElement]::FromHandle($candidate)
    $tab=$browser.FindFirst([Windows.Automation.TreeScope]::Descendants,[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty,[Windows.Automation.ControlType]::Document))
    if($tab -and !$tab.Current.IsOffscreen -and $tab.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value -cmatch $expected){$candidate}
   }catch{}
  })
  if($matchesBySite.Count -eq 1){$windows=$matchesBySite}
 }
}
if($windows.Length -ne 1){
 if($action -eq 'gmailActive' -and !$windows.Length){'no';exit}
 throw 'Open the correct Chrome tab'
}
$hw=$windows[0]
if([Controls]::IsIconic($hw)){$null=[Controls]::ShowWindowAsync($hw,9)}
$null=[Controls]::SetForegroundWindow($hw)
Start-Sleep -Milliseconds 170
$root=[Windows.Automation.AutomationElement]::FromHandle($hw)
$scope=[Windows.Automation.TreeScope]::Descendants
function Find-MayaType($element,$type){
 $condition=[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty,$type)
 $element.FindAll($scope,$condition)
}
function Get-MayaDocument{
 $d=$root.FindFirst($scope,[Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::ControlTypeProperty,[Windows.Automation.ControlType]::Document))
 if(!$d -or $d.Current.IsOffscreen){throw 'No matching browser control'}
 return $d
}
function Get-MayaAddress{
 $doc=Get-MayaDocument
 $url=$doc.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern).Current.Value
 if($url -cmatch '^https://(www\.youtube\.com|youtube\.com|mail\.google\.com|www\.google\.com|github\.com)/'){return $url}
 return ''
}
function Assert-MayaFocus{
 if([Controls]::GetForegroundWindow() -ne $hw){throw 'Focus denied'}
}
$address=''
for($retry=0;$retry -lt 10;$retry++){
 try{$address=Get-MayaAddress}catch{$address=''}
 if($action -eq 'gmailActive' -or ($mail -and $address -match '^https://mail\.google\.com/mail/') -or (!$mail -and $address -and ($action -notin 'player','videoResult','speed','seek' -or $address -match '^https://(www\.)?youtube\.com/'))){break}
 Start-Sleep -Milliseconds 220
}
if($action -eq 'gmailActive'){if($address -match '^(https://)?mail\.google\.com/'){'yes'}else{'no'};exit}
if(!$address -or ($mail -and $address -notmatch '^(https://)?mail\.google\.com/mail/')){throw 'Open the correct Chrome tab'}
function Assert-MayaTab{
 Wait-MayaSpeech
 $current=Get-MayaAddress
 if($current -cne $address){
  if(!$mail -or ($current -split '#')[0] -cne ($address -split '#')[0]){throw 'Open the correct Chrome tab'}
 }
}
function Send-MayaKey($keys){
 Assert-MayaTab
 Assert-MayaFocus
 [Windows.Forms.SendKeys]::SendWait($keys)
 Start-Sleep -Milliseconds 95
}

function Find-MayaVisualButton([string]$label){
 Assert-MayaTab
 Assert-MayaFocus
 . (Join-Path $PSScriptRoot 'ocr.ps1')
 $b=Get-MayaCalcHighlight $hw $root.Current.BoundingRectangle 0 $label|ConvertFrom-Json
 Assert-MayaTab
 $buttons=@(Find-MayaType (Get-MayaDocument) ([Windows.Automation.ControlType]::Button)|Where-Object {
   $c=$_.Current
   !$c.IsOffscreen -and $c.IsEnabled -and $c.BoundingRectangle.Contains([double]($b.x+$b.width/2),[double]($b.y+$b.height/2)) -and (!$c.Name -or $c.Name.StartsWith($label,[StringComparison]::OrdinalIgnoreCase))
 })
 if($buttons.Count -eq 1){return $buttons[0]}
 throw 'No matching browser control'
}
function Find-MayaElement($pattern,$types){
 for($i=0;$i -le 3;$i++){
  $doc=Get-MayaDocument
  $elements=@(foreach($typeName in $types){
   $type=[Windows.Automation.ControlType]::LookupById([Windows.Automation.ControlType]::($typeName.Split('.')[1]).Id)
   foreach($item in (Find-MayaType $doc $type)){
     $c=$item.Current
     if($c.Name -match $pattern -and !$c.IsOffscreen -and !$c.IsPassword -and $c.IsEnabled){$item}
   }
  })
  if($elements.Count -eq 1){return $elements[0]}
  if($elements.Count -gt 1){break}
  Start-Sleep -Milliseconds 220
 }
 throw 'No matching browser control'
}
function Aim-MayaControl($el){
 Assert-MayaTab
 $rect=$el.Current.BoundingRectangle
 if($el.Current.IsOffscreen -or $rect.IsEmpty -or $rect.Width -lt 1){throw 'No matching browser control'}
 [Controls]::Aim(($rect.X+$rect.Width/2),($rect.Y+$rect.Height/2))
 Assert-MayaTab
 if(!$el.Current.BoundingRectangle.Equals($rect)){throw 'No matching browser control'}
}
function Invoke-MayaUI($el,$operation='click'){
 Aim-MayaControl $el
 if($operation -eq 'point'){Start-Sleep -Milliseconds 650;return}
 $invoke=$null
 if($operation -eq 'click' -and $el.TryGetCurrentPattern([Windows.Automation.InvokePattern]::Pattern,[ref]$invoke)){
   $invoke.Invoke();return
 }
 Assert-MayaFocus
 $box=$el.Current.BoundingRectangle
 if($el.Current.IsOffscreen -or $box.Width -lt 2 -or $box.Height -lt 2){throw 'No matching browser control'}
 [Controls]::Pointer($hw,$operation,($box.X+$box.Width/2),($box.Y+$box.Height/2),0,0)
}
$button='ControlType.Button'
if($action -eq 'guide'){
 try{ $el=Find-MayaElement ('^'+[regex]::Escape($step.target)+'$') @($button,'ControlType.Hyperlink','ControlType.Edit')}catch{
   if($step.target -notmatch '^[A-Za-z]{2,24}$'){throw}
   $el=Find-MayaVisualButton $step.target
 }
 Invoke-MayaUI $el 'point'; 'Pointing at the control.';exit
}
if($mail){
 if($action -eq 'reviewSend'){
   Invoke-MayaUI (Find-MayaElement '^Send( \(|$)' $button) 'point';'Review the message and click Send yourself.';exit
 }
 if($action -in 'compose','draft','mailEdit'){
   $existing=@(Find-MayaType (Get-MayaDocument) ([Windows.Automation.ControlType]::Edit)|Where-Object {$_.Current.Name -eq 'Subject' -and !$_.Current.IsOffscreen})
   if($existing.Count -gt 1){throw 'Select an empty draft'}
   if(!$existing.Count){
     try{     $compose=Find-MayaElement '^Compose( mail)?$' $button}catch{$compose=Find-MayaVisualButton 'Compose'}
     Invoke-MayaUI $compose
     Start-Sleep -Milliseconds 450
   }
 }
 [Console]::Error.WriteLine('stage:compose')
 $subject=Find-MayaElement '^Subject$' 'ControlType.Edit'
 if($action -eq 'compose'){'Compose opened.';exit}
 function Read-MayaField($el){
   $vp=$null
   if($el.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$vp)){return [string]$vp.Current.Value}
   return $el.GetCurrentPattern([Windows.Automation.TextPattern]::Pattern).DocumentRange.GetText(-1)
 }
 function Confirm-MayaField($el,$expected){
   for($attempt=0;$attempt -le 3;$attempt++){
     $read=[string](Read-MayaField $el)
     if($read.Replace("`r",'').TrimEnd() -ceq $expected.Replace("`r",'').TrimEnd()){return}
     Start-Sleep -Milliseconds (90*($attempt+1))
   }
   throw 'Check the draft in Gmail'
 }
 function Set-MayaField($el,[string]$value,$empty){
   Aim-MayaControl $el
   $el.SetFocus()
   Assert-MayaTab
   $before=[string](Read-MayaField $el)
   if($el.Current.IsPassword -or ($empty -and $before.Trim())){throw 'Select an empty draft'}
   $vp=$null
   if($el.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$vp) -and !$vp.Current.IsReadOnly){
     $parts=[Globalization.StringInfo]::GetTextElementEnumerator($value)
     $short=$value.Length -le 64 -and $value -notmatch '@|\n' -and $empty
     if($short){
       $prefix=''
       while($parts.MoveNext()){
         if([string]::IsNullOrWhiteSpace($parts.GetTextElement())){continue}
         Wait-MayaSpeech
         Confirm-MayaField $el $prefix
         $prefix=$value.Substring(0,$parts.ElementIndex+$parts.GetTextElement().Length)
         Assert-MayaTab
         $vp.SetValue($prefix)
         Start-Sleep -Milliseconds 22
       }
     }else{$vp.SetValue($value)}
   }else{
     if($before.Trim() -or $value -match '[\x00-\x09\x0B-\x1F]' -or ($value.Contains("`n") -and $el.Current.Name -notmatch '^Message Body')){throw 'Check the draft in Gmail'}
     Assert-MayaFocus
     $el.SetFocus()
     foreach($ch in $value.ToCharArray()){
       Assert-MayaTab
       if(!$el.Current.HasKeyboardFocus){throw 'Focus denied'}
       $key=if($ch -eq "`n"){'+{ENTER}'}elseif('+^%~()[]{}'.Contains([string]$ch)){'{'+$ch+'}'}else{[string]$ch}
       Send-MayaKey $key
     }
   }
   Start-Sleep -Milliseconds 90
   Confirm-MayaField $el $value
 }
 if($action -eq 'draft'){
   if(([string](Read-MayaField $subject)).Trim()){throw 'Select an empty draft'}
   [Console]::Error.WriteLine('stage:recipient')
   try{$to=Find-MayaElement '^(To|To recipients|Recipients|To field|To recipients.*|To,.*)$' 'ControlType.Edit'}catch{$to=Find-MayaElement '^(To|To recipients.*|Recipients)$' 'ControlType.ComboBox'}
   Set-MayaField $to $step.target $true
   $subject.SetFocus()
   Start-Sleep -Milliseconds 240
   Assert-MayaTab
   try{$recipient=[string](Read-MayaField $to)}catch{$recipient=''}
   if($recipient.Trim() -ne $step.target){
     $chips=@((Get-MayaDocument).FindAll($scope,[Windows.Automation.Condition]::TrueCondition)|Where-Object {$_.Current.Name -match [regex]::Escape($step.target) -and !$_.Current.IsOffscreen})
     if(!$chips.Count){throw 'Check the draft in Gmail'}
   }
 }
 if($action -eq 'draft' -or $step.target -eq 'subject'){[Console]::Error.WriteLine('stage:subject');Set-MayaField $subject $step.value ($action -eq 'draft')}
 if($action -eq 'draft' -or $step.target -eq 'body'){
   [Console]::Error.WriteLine('stage:body')
   $body=Find-MayaElement '^(Message Body|Message body|Message Body,.*)$' @('ControlType.Edit','ControlType.Document')
   $text=if($action -eq 'draft'){$step.body}else{$step.value}
   Set-MayaField $body $text ($action -eq 'draft')
 }
 'Draft fields updated. Verify the recipient in Gmail. Nothing sent.';exit
}
if($action -in 'back','forward','refresh','scroll'){
 $key=@{back='%{LEFT}';forward='%{RIGHT}';refresh='{F5}';scroll='{PGDN}'}[$action]
 if($action -eq 'scroll' -and $step.target -eq 'up'){$key='{PGUP}'}
 Send-MayaKey $key;'Navigation requested.';exit
}
if($address -notmatch '^(https://)?(www\.)?youtube\.com/'){throw 'Open the correct Chrome tab'}
if($action -eq 'videoResult'){
 if($address -match '/watch\?'){
   Send-MayaKey '%{LEFT}'
   for($n=0;$n -lt 12;$n++){Start-Sleep -Milliseconds 160;$address=Get-MayaAddress;if($address -match '/results\?'){break}}
 }
 if($address -notmatch '/results\?'){throw 'Open the correct Chrome tab'}
 [Console]::Error.WriteLine('stage:results')
 for($retry=0;$retry -lt 7;$retry++){
 $links=Find-MayaType (Get-MayaDocument) ([Windows.Automation.ControlType]::Hyperlink)
 $seen=@{}
 $results=@(foreach($link in $links){
   $vp=$null
   if(!$link.Current.Name){continue}
   if($link.TryGetCurrentPattern([Windows.Automation.ValuePattern]::Pattern,[ref]$vp)){$href=$vp.Current.Value}
   else{$href=$link.GetCurrentPropertyValue([Windows.Automation.AutomationElement]::HelpTextProperty)}
   if($href -match '^https://(?:www\.)?youtube\.com/watch\?v=([\w-]+)' -and !$seen[$Matches[1]]){$seen[$Matches[1]]=1;[pscustomobject]@{Item=$link;Video=$Matches[1]}}
 })
 if($results.Count -ge [int]$step.target){break}
 Start-Sleep -Milliseconds 280
 Assert-MayaTab
 }
 if($results.Count -lt [int]$step.target){throw 'No matching browser control'}
 $chosen=$results[([int]$step.target-1)]
 $link=$chosen.Item
 Assert-MayaTab
 if($link.Current.IsOffscreen){
  $scroll=$null
  if($link.TryGetCurrentPattern([Windows.Automation.ScrollItemPattern]::Pattern,[ref]$scroll)){$scroll.ScrollIntoView();Start-Sleep -Milliseconds 200}
 }
 if(!$link.Current.IsOffscreen){Invoke-MayaUI $link}
 else{Assert-MayaTab;$link.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()}
 for($attempt=0;$attempt -le 3;$attempt++){
   Start-Sleep -Milliseconds (260*($attempt+1))
   try{if((Get-MayaAddress) -cmatch '/watch\?v=([\w-]+)' -and $Matches[1] -ceq $chosen.Video){'Video page opened.';exit}}catch{}
 }
 throw 'Video navigation unverified'
}
if($address -notmatch '/watch\?'){throw 'Open the correct Chrome tab'}
$doc=Get-MayaDocument
if($step.target -notin 'play','pause','mute','unmute'){
 Assert-MayaFocus
 $doc.SetFocus()
 if([Windows.Automation.AutomationElement]::FocusedElement.Current.ControlType.ProgrammaticName -eq 'ControlType.Edit'){throw 'Focus denied'}
}
if($action -eq 'seek'){
 if([int]$step.target -gt 300 -or [int]$step.target%10){throw 'No matching browser control'}
 Send-MayaKey '0'
 for($i=0;$i -lt [int]$step.target/10;$i++){Send-MayaKey 'l'}
 'Seek requested.';exit
}
if($action -eq 'speed'){
 Invoke-MayaUI (Find-MayaElement '^Settings$' $button)
 Invoke-MayaUI (Find-MayaElement '^Playback speed' 'ControlType.MenuItem')
 Invoke-MayaUI (Find-MayaElement ('^'+[regex]::Escape($step.target -replace '^1$','Normal')+'(x)?$') @('ControlType.MenuItem','ControlType.RadioButton',$button))
 'Speed selected.';exit
}
[Console]::Error.WriteLine('stage:player')
$target=$step.target
if($target -in 'play','pause','mute','unmute'){
 $pattern=if($target -in 'play','pause'){'^(Play|Pause)( \(k\))?$'}else{'^(Mute|Unmute)( \(m\))?$'}
 try{$el=Find-MayaElement $pattern $button}catch{
   Assert-MayaTab
   $doc.SetFocus()
   Assert-MayaFocus
   if([Windows.Automation.AutomationElement]::FocusedElement.Current.ControlType.ProgrammaticName -eq 'ControlType.Edit'){throw 'Focus denied'}
   Send-MayaKey '{TAB}'
   $el=Find-MayaElement $pattern $button
 }
 if($el.Current.Name -match ('^'+$target+'\b')){Invoke-MayaUI $el}
 for($attempt=0;$attempt -le 3;$attempt++){
   Start-Sleep -Milliseconds (200*($attempt+1))
   Assert-MayaTab
   if((Find-MayaElement $pattern $button).Current.Name -notmatch ('^'+$target+'\b')){'Player state verified.';exit}
 }
 throw 'Player did not change'
}
$keys=@{fullscreen='f';exitFullscreen='{ESC}';next='+n';captions='c';skip30='lll';back10='j';louder='{UP}';quieter='{DOWN}'}
if(!$keys.ContainsKey($target)){throw 'No matching browser control'}
Send-MayaKey $keys[$target];'Player shortcut requested.'

# Local authorized Calculator or Chrome window only.
Add-Type -AssemblyName System.Drawing,System.Runtime.WindowsRuntime
function Find-MayaDigit($bitmap,[int]$digit,[string]$label=''){
 $null=[Windows.Media.Ocr.OcrEngine,Windows.Foundation,ContentType=WindowsRuntime]
 $null=[Windows.Media.Ocr.OcrResult,Windows.Foundation,ContentType=WindowsRuntime]
 $null=[Windows.Graphics.Imaging.SoftwareBitmap,Windows.Foundation,ContentType=WindowsRuntime]
 $ocr=[Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages()
 if(!$ocr){throw 'OCR unavailable'}
 $w=$bitmap.Width;$h=$bitmap.Height
 $pixels=$bitmap.LockBits([Drawing.Rectangle]::new(0,0,$w,$h),[Drawing.Imaging.ImageLockMode]::ReadOnly,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
 try{
   $bytes=[byte[]]::new($w*$h*4)
   [Runtime.InteropServices.Marshal]::Copy($pixels.Scan0,$bytes,0,$bytes.Length)
 }finally{$bitmap.UnlockBits($pixels)}
 $img=[Windows.Graphics.Imaging.SoftwareBitmap]::new([Windows.Graphics.Imaging.BitmapPixelFormat]::Bgra8,$w,$h,[Windows.Graphics.Imaging.BitmapAlphaMode]::Ignore)
 try{
   $img.CopyFromBuffer([System.Runtime.InteropServices.WindowsRuntime.WindowsRuntimeBufferExtensions]::AsBuffer($bytes))
   $future=$ocr.RecognizeAsync($img)
   $method=[System.WindowsRuntimeSystemExtensions].GetMethods()|Where-Object {$_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'}|Select-Object -First 1
   $task=$method.MakeGenericMethod([Windows.Media.Ocr.OcrResult]).Invoke($null,@($future))
   if(!$task.Wait(3000)){throw 'OCR timed out'}
   if($label){
     $hits=@($task.Result.Lines|ForEach-Object {$_.Words}|Where-Object {$_.Text -eq $label})
     if($hits.Count -ne 1){throw 'No unique match'}
     return $hits[0].BoundingRect
   }
   $words=@($task.Result.Lines|ForEach-Object {$_.Words}|Where-Object {$_.Text -eq "$digit" -and $_.BoundingRect.Y -gt $h*0.25})
   if($words.Count -ne 1){throw 'No unique match'}
   return $words[0].BoundingRect
 }finally{$img.Dispose()}
}
function Get-MayaCalcHighlight($handle,$bounds,$digit,$label=''){
 if($bounds.Width -gt 3000 -or $bounds.Height -gt 3000 -or [Controls]::IsIconic($handle)){throw 'No unique match'}
 $bmp=[Drawing.Bitmap]::new([int]$bounds.Width,[int]$bounds.Height)
 try{
   $g=[Drawing.Graphics]::FromImage($bmp)
   $dc=$g.GetHdc()
   try{if(![Controls]::PrintWindow($handle,$dc,2)){throw 'No unique match'}}
   finally{$g.ReleaseHdc($dc);$g.Dispose()}
   $b=Find-MayaDigit $bmp $digit $label
   @{x=[int]($bounds.X+$b.X);y=[int]($bounds.Y+$b.Y);width=[int]$b.Width;height=[int]$b.Height}|ConvertTo-Json -Compress
 }finally{$bmp.Dispose()}
}

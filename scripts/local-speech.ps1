$ErrorActionPreference = 'Stop'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
Add-Type -AssemblyName System.Speech

$request = [Console]::In.ReadToEnd() | ConvertFrom-Json
$synth = [System.Speech.Synthesis.SpeechSynthesizer]::new()
$wave = [IO.MemoryStream]::new()
try {
    $english = @($synth.GetInstalledVoices() | Where-Object {
        $_.Enabled -and $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq 'en'
    })
    $locale = if ($request.accent -eq 'uk') { 'en-GB' } else { 'en-US' }
    $voice = @($english | Where-Object { $_.VoiceInfo.Culture.Name -eq $locale } | Select-Object -First 1)
    if (!$voice.Count) { $voice = @($english | Select-Object -First 1) }
    if (!$voice.Count) { exit 2 }
    $synth.SelectVoice($voice[0].VoiceInfo.Name)
    $synth.SetOutputToWaveStream($wave)
    $synth.Speak([string]$request.text)
    $synth.SetOutputToNull()
    $bytes = $wave.ToArray()
    [Console]::OpenStandardOutput().Write($bytes, 0, $bytes.Length)
} finally {
    $synth.Dispose()
    $wave.Dispose()
}

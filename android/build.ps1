# Build from the static dist/ folder produced by npm run build.
param([string]$Jdk = $env:JAVA_HOME)

$ErrorActionPreference = 'Stop'
$dist = (Resolve-Path (Join-Path $PSScriptRoot '../dist')).Path
foreach ($file in '.nojekyll','index.html','editor.html','game.js','editor.js','start.js','loading.css','load-stars.svg','load-hills.svg','course-map.css','map-islands.svg','map-clouds.svg','room.html','room.js','room.css','room-island.svg') {
    if (!(Test-Path -LiteralPath "$dist/$file")) { throw "Missing dist/$file. Run npm run build first." }
}
$cache = Join-Path $env:TEMP 'kubo-android-tools'
$build = Join-Path $cache ([guid]::NewGuid().ToString('N'))
$keyDir = Join-Path $env:LOCALAPPDATA 'KUBO-Sky-Run'
$output = Join-Path $PSScriptRoot 'out'
$null = New-Item -ItemType Directory -Force -Path $build, $keyDir, $output

function Invoke-KuboTool([string]$Executable) {
    & $Executable @args
    if ($LASTEXITCODE -ne 0) { throw "$Executable exited with code $LASTEXITCODE" }
}

function Get-KuboTool([string]$Name, [string]$Url, [string]$Sha256) {
    $dest = Join-Path $cache $Name
    if ((Test-Path -LiteralPath $dest) -and (Get-FileHash -LiteralPath $dest).Hash -eq $Sha256) { return }
    Write-Host "Downloading $Name"
    Invoke-KuboTool curl.exe -fsSL --retry 3 --output "$build/download" $Url
    if ($Name -eq 'android34.jar') {
        $bytes = [Convert]::FromBase64String([IO.File]::ReadAllText("$build/download"))
        [IO.File]::WriteAllBytes("$build/download", $bytes)
    }
    if ((Get-FileHash -LiteralPath "$build/download").Hash -ne $Sha256) { throw "SHA-256 mismatch for $Name" }
    Copy-Item -LiteralPath "$build/download" -Destination $dest -Force
}

if (!$Jdk -and (Get-Command javac.exe -ErrorAction SilentlyContinue)) {
    $Jdk = Split-Path (Split-Path (Get-Command javac.exe).Source)
}
if (!$Jdk) {
    Get-KuboTool 'zulu.zip' 'https://cdn.azul.com/zulu/bin/zulu17.54.21-ca-jdk17.0.13-win_x64.zip' 'cd49f12e8d5420758fa0196f7e602d5edf29f2e03dc7753b80e6df0148e8c522'
    $Jdk = Join-Path $cache 'zulu17.54.21-ca-jdk17.0.13-win_x64'
    if (!(Test-Path -LiteralPath "$Jdk/bin/javac.exe")) {
        Invoke-KuboTool tar.exe -xf "$cache/zulu.zip" -C $cache
    }
}
$maven = 'https://dl.google.com/dl/android/maven2/com/android/tools'
$sdk = 'https://android.googlesource.com/platform/prebuilts/sdk/+/3af7c93524be6f51e092b87b17f009f13ee98b43'
Get-KuboTool 'android34.jar' "$sdk/34/public/android.jar?format=TEXT" '802de40af3f2967e56c4d1e9b75a19963815bf4b6c73ce2bbd24ecd9f7561e10'
Get-KuboTool 'aapt2.jar' "$maven/build/aapt2/8.7.3-12006047/aapt2-8.7.3-12006047-windows.jar" '9406af8e4742da01e4ce65773e23bda40ed5f599917b38cacc261c9ba0952331'
Get-KuboTool 'r8.jar' "$maven/r8/8.7.18/r8-8.7.18.jar" '58366f77067207c39a17d469de7b05701d2877212a9c55201bcb0af43e59e903'
Get-KuboTool 'apksig.jar' "$maven/build/apksig/8.7.3/apksig-8.7.3.jar" 'c070ed1394629d74641aa0906f60b2ffa1ee77e6366a1f93437f59717b1aeb89'
Invoke-KuboTool tar.exe -xf "$cache/aapt2.jar" -C $build aapt2.exe

$java = "$Jdk/bin/java.exe"
$javac = "$Jdk/bin/javac.exe"
$aapt = "$build/aapt2.exe"
$routes = "$PSScriptRoot/src/Routes.java"
$api = "$cache/android34.jar"
Invoke-KuboTool $javac -d "$build/test" $routes "$PSScriptRoot/test/RoutesTest.java"
Invoke-KuboTool $java -cp "$build/test" site.buharev.kubo.RoutesTest
Invoke-KuboTool $javac --release 8 -cp $api -d "$build/classes" $routes "$PSScriptRoot/src/GameActivity.java"
Invoke-KuboTool "$Jdk/bin/jar.exe" --create --file "$build/classes.jar" -C "$build/classes" .
Invoke-KuboTool $java -cp "$cache/r8.jar" com.android.tools.r8.D8 --release --lib $api --min-api 26 --output $build "$build/classes.jar"
Invoke-KuboTool $aapt compile --dir "$PSScriptRoot/res" -o "$build/res.zip"
$unsigned = "$build/unsigned.apk"
Invoke-KuboTool $aapt link --manifest "$PSScriptRoot/AndroidManifest.xml" -I $api -o $unsigned "$build/res.zip"
Add-Type -AssemblyName System.IO.Compression.FileSystem
$assets = [ordered]@{}
foreach ($file in Get-ChildItem -LiteralPath $dist -Recurse -File -Force) {
    # Social cards are retrieved from the public HTTPS URLs by link preview clients.
    if ($file.FullName.StartsWith("$dist\about\")) { continue }
    if ($file.Name -eq '.nojekyll' -or $file.Name -like 'kubo-*v*.jpg') { continue }
    if ($file.Extension -notin '.js','.css','.html','.png','.webp','.svg','.mp3','.woff2') { throw "Unexpected file in dist: $file" }
    # The Windows version of aapt2 -A emits backslashes for nested folders.
    $path = 'assets/' + $file.FullName.Substring($dist.Length + 1).Replace('\','/')
    $assets[$path] = $file.FullName
}
$zip = [IO.Compression.ZipFile]::Open($unsigned, 'Update')
try {
    $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, "$build/classes.dex", 'classes.dex')
    foreach ($path in $assets.Keys) {
        $null = [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($zip, $assets[$path], $path)
    }
} finally { $zip.Dispose() }

# A local test key only. Windows protects its password for the current user.
$store = "$keyDir/test-key.p12"
$passFile = "$keyDir/test-key.dpapi"
$signed = "$build/KUBO-Sky-Run.apk"
try {
    if (Test-Path -LiteralPath $store) {
        $pass = Get-Content -LiteralPath $passFile | ConvertTo-SecureString
        $env:KUBO_TEST_STORE_PASS = [Net.NetworkCredential]::new('', $pass).Password
    } else {
        $env:KUBO_TEST_STORE_PASS = [guid]::NewGuid().ToString('N')
        $env:KUBO_TEST_STORE_PASS | ConvertTo-SecureString -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $passFile
        Invoke-KuboTool "$Jdk/bin/keytool.exe" -genkeypair -keystore $store -storetype PKCS12 '-storepass:env' KUBO_TEST_STORE_PASS -alias kubo -dname "CN=KUBO Local Test" -keyalg RSA -keysize 2048 -validity 10000
    }
    Invoke-KuboTool $java -cp "$cache/apksig.jar" "$PSScriptRoot/tools/SignApk.java" $store $unsigned $signed
} finally {
    Remove-Item -LiteralPath Env:KUBO_TEST_STORE_PASS -ErrorAction SilentlyContinue
}
Invoke-KuboTool $aapt dump badging $signed
$zip = [IO.Compression.ZipFile]::OpenRead($signed)
try {
    foreach ($path in $assets.Keys) {
        $entry = $zip.GetEntry($path)
        if (!$entry) { throw "Missing $path" }
        $stream = $entry.Open()
        try {
            if ((Get-FileHash -InputStream $stream).Hash -ne (Get-FileHash -LiteralPath $assets[$path]).Hash) { throw "Incorrect $path" }
        } finally { $stream.Dispose() }
    }
    if (!$zip.GetEntry('classes.dex')) { throw 'Missing Android code' }
    Write-Host "Verified $($assets.Count) packaged assets against dist/."
} finally { $zip.Dispose() }
Copy-Item -LiteralPath $signed -Destination $output -Force
Get-FileHash -LiteralPath "$output/KUBO-Sky-Run.apk" | Format-List
if ((Split-Path (Resolve-Path -LiteralPath $build).Path) -eq $cache) {
    Remove-Item -LiteralPath $build -Recurse -Force
}

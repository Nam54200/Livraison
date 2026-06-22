param(
    [int]$Port = 8787,
    [switch]$NoBrowser,
    [int]$StopAfterRequests = 0
)

$ErrorActionPreference = "Stop"

$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$PublicDir = Join-Path $Root "public"
$DataDir = Join-Path $Root "data"
$DataFile = Join-Path $DataDir "courses.json"

if (!(Test-Path $PublicDir)) {
    throw "Le dossier public est introuvable."
}

if (!(Test-Path $DataDir)) {
    New-Item -ItemType Directory -Path $DataDir | Out-Null
}

if (!(Test-Path $DataFile)) {
    "[]" | Set-Content -Path $DataFile -Encoding UTF8
}

function Get-LocalIpAddresses {
    $items = @()

    try {
        $items += Get-NetIPAddress -AddressFamily IPv4 -ErrorAction Stop |
            Where-Object {
                $_.IPAddress -notlike "127.*" -and
                $_.IPAddress -notlike "169.254.*" -and
                $_.PrefixOrigin -ne "WellKnown"
            } |
            Select-Object -ExpandProperty IPAddress
    } catch {
        try {
            $items += [System.Net.Dns]::GetHostAddresses($env:COMPUTERNAME) |
                Where-Object { $_.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork } |
                ForEach-Object { $_.IPAddressToString }
        } catch {
            $items = @()
        }
    }

    return @($items | Where-Object { $_ } | Sort-Object -Unique)
}

function Get-PhoneUrls {
    $urls = @()
    foreach ($ip in Get-LocalIpAddresses) {
        $urls += "http://$ip`:$Port/telephone"
    }
    return @($urls)
}

function Read-Courses {
    if (!(Test-Path $DataFile)) {
        return @()
    }

    $raw = Get-Content -Path $DataFile -Raw -Encoding UTF8
    if ([string]::IsNullOrWhiteSpace($raw)) {
        return @()
    }

    $items = $raw | ConvertFrom-Json
    if ($null -eq $items) {
        return @()
    }

    return @($items)
}

function Write-Courses {
    param([AllowNull()][object[]]$Courses)

    if ($null -eq $Courses) {
        $Courses = @()
    }

    $json = ConvertTo-Json -InputObject @($Courses) -Depth 12
    if ([string]::IsNullOrWhiteSpace($json)) {
        $json = "[]"
    }

    $json | Set-Content -Path $DataFile -Encoding UTF8
}

function New-JsonBytes($Value) {
    $json = ConvertTo-Json -InputObject $Value -Depth 12
    return [System.Text.Encoding]::UTF8.GetBytes($json)
}

function New-JsonArrayBytes([object[]]$Value) {
    if ($null -eq $Value) {
        $Value = @()
    }

    $json = ConvertTo-Json -InputObject @($Value) -Depth 12
    if ([string]::IsNullOrWhiteSpace($json)) {
        $json = "[]"
    }

    return [System.Text.Encoding]::UTF8.GetBytes($json)
}

function Send-Bytes($Stream, [int]$Status, [string]$ContentType, [byte[]]$Body, [hashtable]$ExtraHeaders) {
    $reasons = @{
        200 = "OK"
        201 = "Created"
        204 = "No Content"
        302 = "Found"
        400 = "Bad Request"
        404 = "Not Found"
        405 = "Method Not Allowed"
        500 = "Internal Server Error"
    }

    if ($null -eq $Body) {
        $Body = [byte[]]@()
    }

    $reason = $reasons[$Status]
    if (!$reason) {
        $reason = "OK"
    }

    $headerLines = New-Object System.Collections.Generic.List[string]
    $headerLines.Add("HTTP/1.1 $Status $reason")
    $headerLines.Add("Content-Type: $ContentType")
    $headerLines.Add("Content-Length: $($Body.Length)")
    $headerLines.Add("Cache-Control: no-store")
    $headerLines.Add("Connection: close")
    $headerLines.Add("Access-Control-Allow-Origin: *")
    $headerLines.Add("Access-Control-Allow-Headers: Content-Type")
    $headerLines.Add("Access-Control-Allow-Methods: GET, POST, DELETE, OPTIONS")

    if ($ExtraHeaders) {
        foreach ($key in $ExtraHeaders.Keys) {
            $headerLines.Add("$key`: $($ExtraHeaders[$key])")
        }
    }

    $headers = ($headerLines -join "`r`n") + "`r`n`r`n"
    $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($headers)
    $Stream.Write($headerBytes, 0, $headerBytes.Length)

    if ($Body.Length -gt 0) {
        $Stream.Write($Body, 0, $Body.Length)
    }
}

function Send-Text($Stream, [int]$Status, [string]$Text) {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($Text)
    Send-Bytes $Stream $Status "text/plain; charset=utf-8" $bytes $null
}

function Send-Json($Stream, [int]$Status, $Value) {
    Send-Bytes $Stream $Status "application/json; charset=utf-8" (New-JsonBytes $Value) $null
}

function Send-JsonArray($Stream, [int]$Status, [object[]]$Value) {
    Send-Bytes $Stream $Status "application/json; charset=utf-8" (New-JsonArrayBytes $Value) $null
}

function Send-Redirect($Stream, [string]$Location) {
    Send-Bytes $Stream 302 "text/plain; charset=utf-8" ([System.Text.Encoding]::UTF8.GetBytes("")) @{ Location = $Location }
}

function Get-MimeType([string]$Path) {
    switch ([System.IO.Path]::GetExtension($Path).ToLowerInvariant()) {
        ".html" { return "text/html; charset=utf-8" }
        ".css" { return "text/css; charset=utf-8" }
        ".js" { return "application/javascript; charset=utf-8" }
        ".json" { return "application/json; charset=utf-8" }
        ".webmanifest" { return "application/manifest+json; charset=utf-8" }
        ".svg" { return "image/svg+xml" }
        ".png" { return "image/png" }
        ".ico" { return "image/x-icon" }
        default { return "application/octet-stream" }
    }
}

function Read-HttpRequest($Client) {
    $stream = $Client.GetStream()
    $stream.ReadTimeout = 5000

    $buffer = New-Object byte[] 8192
    $data = New-Object System.Collections.Generic.List[byte]
    $headerEnd = -1

    while ($headerEnd -lt 0) {
        $read = $stream.Read($buffer, 0, $buffer.Length)
        if ($read -le 0) {
            break
        }

        for ($i = 0; $i -lt $read; $i++) {
            $data.Add($buffer[$i])
        }

        $bytesSoFar = $data.ToArray()
        $textSoFar = [System.Text.Encoding]::ASCII.GetString($bytesSoFar)
        $headerEnd = $textSoFar.IndexOf("`r`n`r`n")

        if ($data.Count -gt 1048576) {
            throw "La requête est trop grande."
        }
    }

    if ($headerEnd -lt 0) {
        return $null
    }

    $allBytes = $data.ToArray()
    $headerText = [System.Text.Encoding]::ASCII.GetString($allBytes, 0, $headerEnd)
    $lines = $headerText -split "`r`n"
    if ($lines.Length -eq 0) {
        return $null
    }

    $requestParts = $lines[0] -split " "
    if ($requestParts.Length -lt 2) {
        return $null
    }

    $headers = @{}
    for ($i = 1; $i -lt $lines.Length; $i++) {
        $line = $lines[$i]
        $index = $line.IndexOf(":")
        if ($index -gt 0) {
            $name = $line.Substring(0, $index).Trim().ToLowerInvariant()
            $value = $line.Substring($index + 1).Trim()
            $headers[$name] = $value
        }
    }

    $contentLength = 0
    if ($headers.ContainsKey("content-length")) {
        [int]::TryParse($headers["content-length"], [ref]$contentLength) | Out-Null
    }

    $bodyStart = $headerEnd + 4
    $currentBodyBytes = $allBytes.Length - $bodyStart

    while ($currentBodyBytes -lt $contentLength) {
        $read = $stream.Read($buffer, 0, [Math]::Min($buffer.Length, $contentLength - $currentBodyBytes))
        if ($read -le 0) {
            break
        }

        for ($i = 0; $i -lt $read; $i++) {
            $data.Add($buffer[$i])
        }

        $allBytes = $data.ToArray()
        $currentBodyBytes = $allBytes.Length - $bodyStart
    }

    $body = ""
    if ($contentLength -gt 0 -and $allBytes.Length -ge ($bodyStart + $contentLength)) {
        $body = [System.Text.Encoding]::UTF8.GetString($allBytes, $bodyStart, $contentLength)
    }

    $rawTarget = $requestParts[1]
    $path = $rawTarget
    $query = ""
    $queryIndex = $rawTarget.IndexOf("?")
    if ($queryIndex -ge 0) {
        $path = $rawTarget.Substring(0, $queryIndex)
        $query = $rawTarget.Substring($queryIndex + 1)
    }

    return [PSCustomObject]@{
        Method = $requestParts[0].ToUpperInvariant()
        Path = [System.Uri]::UnescapeDataString($path)
        Query = $query
        Body = $body
        Headers = $headers
        Stream = $stream
    }
}

function Get-RequestJson($Request) {
    if ([string]::IsNullOrWhiteSpace($Request.Body)) {
        return $null
    }

    return $Request.Body | ConvertFrom-Json
}

function Serve-StaticFile($Stream, [string]$RelativePath) {
    $safeRelative = $RelativePath.TrimStart("/")
    $safeRelative = $safeRelative -replace "/", [System.IO.Path]::DirectorySeparatorChar
    $target = Join-Path $PublicDir $safeRelative
    $fullPublic = [System.IO.Path]::GetFullPath($PublicDir)
    $fullTarget = [System.IO.Path]::GetFullPath($target)

    if (!$fullTarget.StartsWith($fullPublic, [System.StringComparison]::OrdinalIgnoreCase) -or !(Test-Path $fullTarget)) {
        Send-Text $Stream 404 "Fichier introuvable."
        return
    }

    $bytes = [System.IO.File]::ReadAllBytes($fullTarget)
    Send-Bytes $Stream 200 (Get-MimeType $fullTarget) $bytes $null
}

function Handle-Api($Request) {
    $stream = $Request.Stream

    if ($Request.Method -eq "OPTIONS") {
        Send-Bytes $stream 204 "text/plain; charset=utf-8" ([byte[]]@()) $null
        return
    }

    if ($Request.Path -eq "/api/info" -and $Request.Method -eq "GET") {
        Send-Json $stream 200 @{
            computerUrl = "http://localhost:$Port/ordinateur"
            phoneUrls = Get-PhoneUrls
            port = $Port
        }
        return
    }

    if ($Request.Path -eq "/api/courses" -and $Request.Method -eq "GET") {
        Send-JsonArray $stream 200 @(Read-Courses)
        return
    }

    if ($Request.Path -eq "/api/courses" -and $Request.Method -eq "POST") {
        $payload = Get-RequestJson $Request
        $title = ""
        $remark = ""
        $urgent = $false
        $period = "matin"

        if ($payload -and $payload.title) {
            $title = [string]$payload.title
        }
        if ($payload -and $payload.remark) {
            $remark = [string]$payload.remark
        }
        if ($payload -and $null -ne $payload.urgent) {
            $urgent = [bool]$payload.urgent
        }
        if ($payload -and $payload.period) {
            $period = [string]$payload.period
        }

        $title = $title.Trim()
        $remark = $remark.Trim()
        if (@("matin", "apres_midi") -notcontains $period) {
            $period = "matin"
        }

        if ([string]::IsNullOrWhiteSpace($title)) {
            Send-Json $stream 400 @{ error = "Le titre est obligatoire." }
            return
        }

        $now = (Get-Date).ToUniversalTime().ToString("o")
        $course = [PSCustomObject]@{
            id = [System.Guid]::NewGuid().ToString("N")
            title = $title
            remark = $remark
            urgent = $urgent
            period = $period
            status = "a_faire"
            createdAt = $now
            updatedAt = $now
            startedAt = $null
            completedAt = $null
        }

        $courses = @(Read-Courses)
        $courses = @($course) + $courses
        Write-Courses $courses
        Send-Json $stream 201 $course
        return
    }

    if ($Request.Path -match "^/api/courses/([^/]+)/details$" -and $Request.Method -eq "POST") {
        $id = $Matches[1]
        $payload = Get-RequestJson $Request
        $title = ""
        $remark = ""

        if ($payload -and $payload.PSObject.Properties.Name -contains "title") {
            $title = [string]$payload.title
        }
        if ($payload -and $payload.PSObject.Properties.Name -contains "remark") {
            $remark = [string]$payload.remark
        }

        $title = $title.Trim()
        $remark = $remark.Trim()

        if ([string]::IsNullOrWhiteSpace($title)) {
            Send-Json $stream 400 @{ error = "Le titre est obligatoire." }
            return
        }

        $courses = @(Read-Courses)
        $found = $false
        $now = (Get-Date).ToUniversalTime().ToString("o")

        foreach ($course in $courses) {
            if ($course.id -eq $id) {
                if ($course.PSObject.Properties.Name -contains "title") {
                    $course.title = $title
                } else {
                    $course | Add-Member -NotePropertyName title -NotePropertyValue $title
                }

                if ($course.PSObject.Properties.Name -contains "remark") {
                    $course.remark = $remark
                } else {
                    $course | Add-Member -NotePropertyName remark -NotePropertyValue $remark
                }

                $course.updatedAt = $now
                $found = $true
                break
            }
        }

        if (!$found) {
            Send-Json $stream 404 @{ error = "Course introuvable." }
            return
        }

        Write-Courses $courses
        Send-Json $stream 200 ($courses | Where-Object { $_.id -eq $id } | Select-Object -First 1)
        return
    }

    if ($Request.Path -match "^/api/courses/([^/]+)/status$" -and $Request.Method -eq "POST") {
        $id = $Matches[1]
        $payload = Get-RequestJson $Request
        $nextStatus = ""
        if ($payload -and $payload.status) {
            $nextStatus = [string]$payload.status
        }

        $allowed = @("a_faire", "en_cours", "termine")
        if ($allowed -notcontains $nextStatus) {
            Send-Json $stream 400 @{ error = "Statut invalide." }
            return
        }

        $courses = @(Read-Courses)
        $found = $false
        $now = (Get-Date).ToUniversalTime().ToString("o")

        foreach ($course in $courses) {
            if ($course.id -eq $id) {
                $course.status = $nextStatus
                $course.updatedAt = $now

                if ($nextStatus -eq "en_cours" -and !$course.startedAt) {
                    $course.startedAt = $now
                }

                if ($nextStatus -eq "termine") {
                    $course.completedAt = $now
                }

                if ($nextStatus -ne "termine") {
                    $course.completedAt = $null
                }

                $found = $true
                break
            }
        }

        if (!$found) {
            Send-Json $stream 404 @{ error = "Course introuvable." }
            return
        }

        Write-Courses $courses
        Send-Json $stream 200 ($courses | Where-Object { $_.id -eq $id } | Select-Object -First 1)
        return
    }

    if ($Request.Path -match "^/api/courses/([^/]+)/period$" -and $Request.Method -eq "POST") {
        $id = $Matches[1]
        $payload = Get-RequestJson $Request
        $nextPeriod = ""
        if ($payload -and $payload.period) {
            $nextPeriod = [string]$payload.period
        }

        $allowed = @("matin", "apres_midi")
        if ($allowed -notcontains $nextPeriod) {
            Send-Json $stream 400 @{ error = "Demi-journée invalide." }
            return
        }

        $courses = @(Read-Courses)
        $found = $false
        $now = (Get-Date).ToUniversalTime().ToString("o")

        foreach ($course in $courses) {
            if ($course.id -eq $id) {
                if ($course.PSObject.Properties.Name -contains "period") {
                    $course.period = $nextPeriod
                } else {
                    $course | Add-Member -NotePropertyName period -NotePropertyValue $nextPeriod
                }

                $course.updatedAt = $now
                $found = $true
                break
            }
        }

        if (!$found) {
            Send-Json $stream 404 @{ error = "Course introuvable." }
            return
        }

        Write-Courses $courses
        Send-Json $stream 200 ($courses | Where-Object { $_.id -eq $id } | Select-Object -First 1)
        return
    }

    if ($Request.Path -match "^/api/courses/([^/]+)$" -and $Request.Method -eq "DELETE") {
        $id = $Matches[1]
        $courses = @(Read-Courses)
        $next = @($courses | Where-Object { $_.id -ne $id })

        if ($next.Count -eq $courses.Count) {
            Send-Json $stream 404 @{ error = "Course introuvable." }
            return
        }

        Write-Courses $next
        Send-Json $stream 200 @{ ok = $true }
        return
    }

    Send-Text $stream 404 "Route API introuvable."
}

function Handle-Request($Request) {
    $stream = $Request.Stream

    if ($Request.Path.StartsWith("/api/")) {
        Handle-Api $Request
        return
    }

    switch ($Request.Path) {
        "/" { Send-Redirect $stream "/ordinateur"; return }
        "/ordinateur" { Serve-StaticFile $stream "ordinateur.html"; return }
        "/ordinateur/" { Serve-StaticFile $stream "ordinateur.html"; return }
        "/telephone" { Serve-StaticFile $stream "telephone.html"; return }
        "/telephone/" { Serve-StaticFile $stream "telephone.html"; return }
        default {
            Serve-StaticFile $stream $Request.Path
            return
        }
    }
}

$listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Any, $Port)
$listener.Server.SetSocketOption(
    [System.Net.Sockets.SocketOptionLevel]::Socket,
    [System.Net.Sockets.SocketOptionName]::ReuseAddress,
    $true
)

$listener.Start()

$computerUrl = "http://localhost:$Port/ordinateur"
$phoneUrls = Get-PhoneUrls

Write-Host ""
Write-Host "Application Livreur lancee."
Write-Host "Ordinateur : $computerUrl"
if ($phoneUrls.Count -gt 0) {
    Write-Host "Telephone  : $($phoneUrls[0])"
    if ($phoneUrls.Count -gt 1) {
        foreach ($url in $phoneUrls[1..($phoneUrls.Count - 1)]) {
            Write-Host "             $url"
        }
    }
} else {
    Write-Host "Telephone  : ouvrez http://ADRESSE-DU-PC:$Port/telephone sur le meme reseau."
}
Write-Host ""
Write-Host "Gardez cette fenetre ouverte. Appuyez sur Ctrl+C pour arreter."
Write-Host ""

if (!$NoBrowser) {
    Start-Process $computerUrl
}

try {
    $handledRequests = 0
    while ($true) {
        $client = $listener.AcceptTcpClient()
        try {
            $request = Read-HttpRequest $client
            if ($null -ne $request) {
                Handle-Request $request
                $handledRequests++
            }
        } catch {
            try {
                Send-Json $client.GetStream() 500 @{ error = $_.Exception.Message }
            } catch {
                # The client may already be gone.
            }
        } finally {
            $client.Close()
        }

        if ($StopAfterRequests -gt 0 -and $handledRequests -ge $StopAfterRequests) {
            break
        }
    }
} finally {
    $listener.Stop()
}

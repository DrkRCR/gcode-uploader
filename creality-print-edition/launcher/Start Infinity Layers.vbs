' Silent launcher for Infinity Layers (Creality Print Edition)
' Pass --no-browser to start only the background bridge (for Windows Startup).

Option Explicit

Dim fso, shell, scriptDir, appDir, nodeExe, startJs, logFile, openBrowser, i, cmd

Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

scriptDir = fso.GetParentFolderName(WScript.ScriptFullName)
appDir = fso.GetParentFolderName(scriptDir)
nodeExe = "C:\Program Files\nodejs\node.exe"
If Not fso.FileExists(nodeExe) Then
  nodeExe = "node"
End If
startJs = appDir & "\server\start.js"
logFile = appDir & "\bridge.log"

openBrowser = True
For i = 0 To WScript.Arguments.Count - 1
  If LCase(WScript.Arguments(i)) = "--no-browser" Then
    openBrowser = False
  End If
Next

Function IsBridgeRunning()
  On Error Resume Next
  Dim http
  Set http = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  http.setTimeouts 400, 400, 400, 400
  http.Open "GET", "http://127.0.0.1:5174/api/bridge/info", False
  http.Send
  If Err.Number = 0 And http.Status = 200 Then
    IsBridgeRunning = True
  Else
    IsBridgeRunning = False
  End If
  Err.Clear
  On Error GoTo 0
End Function

If Not IsBridgeRunning() Then
  shell.CurrentDirectory = appDir
  ' Use /s /c with outer quotes around the entire command string so spaces in paths parse cleanly
  cmd = "cmd.exe /s /c """ & Chr(34) & nodeExe & Chr(34) & " " & Chr(34) & startJs & Chr(34) & " >> " & Chr(34) & logFile & Chr(34) & " 2>&1"""
  shell.Run cmd, 0, False

  For i = 1 To 24
    WScript.Sleep 250
    If IsBridgeRunning() Then Exit For
  Next
End If

If openBrowser Then
  shell.Run "http://localhost:5174", 1, False
End If

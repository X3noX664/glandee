' Lance le serveur local s'il ne tourne pas, puis ouvre l'app dans sa propre fenetre.
' Avec "ecoute" (Ctrl+Alt+G) : ouvre ou ferme l'ecoute, et n'ouvre une fenetre que s'il n'y en a pas.
Set sh = CreateObject("WScript.Shell")
dossier = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
Function Vivant()
  On Error Resume Next
  Set h = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  h.setTimeouts 300, 300, 500, 500
  h.Open "GET", "http://127.0.0.1:4310/sante", False
  h.Send
  Vivant = (Err.Number = 0)
  If Vivant Then Vivant = (InStr(h.responseText, "glandee") > 0)
  Err.Clear
End Function
Function Basculer()
  On Error Resume Next
  Set h = CreateObject("MSXML2.ServerXMLHTTP.6.0")
  h.setTimeouts 300, 300, 1000, 2000
  h.Open "POST", "http://127.0.0.1:4310/api/session/bascule", False
  h.setRequestHeader "Content-Type", "application/json"
  h.setRequestHeader "X-Glandee", "1"
  h.Send "{}"
  Basculer = (Err.Number = 0)
  If Basculer Then Basculer = (InStr(h.responseText, """fenetre"":true") > 0)
  Err.Clear
End Function
page = ""
If WScript.Arguments.Count > 0 Then
  If Basculer() Then WScript.Quit
  page = "?ecoute"
End If
If Not Vivant() Then
  sh.Run "node """ & dossier & "\serveur.mjs""", 0, False
  For i = 1 To 40
    WScript.Sleep 150
    If Vivant() Then Exit For
  Next
End If
If Vivant() Then
  sh.Run """C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"" --app=http://127.0.0.1:4310/" & page & " --user-data-dir=""" & CreateObject("Scripting.FileSystemObject").GetParentFolderName(dossier) & "\fenetre"" --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --autoplay-policy=no-user-gesture-required --start-maximized --no-first-run --no-default-browser-check", 1, False
Else
  MsgBox "Glandee n'a pas pu demarrer. Le port 4310 est peut-etre pris.", 48, "Glandee"
End If

Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

dir = fso.GetParentFolderName(WScript.ScriptFullName)
shell.CurrentDirectory = dir

' Show setup window only on the very first run.
' After setup completes once, launch silently and open the browser directly.
ready = fso.FolderExists(dir & "\node_modules\express") And _
        fso.FileExists(dir & "\dist\index.html") And _
        fso.FileExists(dir & "\data\sun_gate.db")

If ready Then
    shell.Run "cmd /c start.bat silent", 0, False
Else
    shell.Run "cmd /c start.bat", 1, False
End If

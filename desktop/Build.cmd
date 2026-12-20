@echo off
cd /d "%~dp0.."
"%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /win32icon:desktop\studio.ico /out:"AI Studios.exe" /reference:System.Windows.Forms.dll desktop\Start.cs

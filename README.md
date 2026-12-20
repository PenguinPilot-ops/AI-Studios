# AI Studios 1.1 Beta

Ein Pixelbüro zum Planen, Zeichnen und Arbeiten mit dem eigenen Codex-Projekt.

## Sofort im Browser

https://ai-studios.focalfoam4.chatgpt.site

Die Webversion speichert Namen, Tafel und Bilder in diesem Browserprofil. Keine Anmeldung, kein Abgleich mit anderen Geräten. Wer dasselbe Profil nutzt, sieht dieselbe Tafel. Vor dem Löschen der Websitedaten wichtige Ansichten als PNG sichern. Die Vorschau unter „Beispielteam“ zeigt ausschließlich Beispiele.

## Lokal mit eigenem Codex

1. ZIP in einen neuen, beschreibbaren Ordner entpacken. Node.js ab Version 22 verwenden. Unter Windows Start.cmd öffnen. Unter macOS oder Linux im entpackten Ordner `node server.mjs` ausführen und http://127.0.0.1:4318 öffnen. Das Terminal offen lassen. Die lokale Adresse funktioniert nur auf demselben Gerät.
2. Unter „Einrichtung & Namen“ die Leitung und Assistenz benennen. Die Namen gelten für dieses Browserprofil. Mit „Ohne Verbindung weiter“ ist die Tafel sofort nutzbar.
3. Optional für den Projektchat die Codex-App oder CLI installieren und mit dem eigenen ChatGPT-Konto anmelden. In Codex **genau den entpackten Ordner** öffnen und dort einen Chat anlegen. Unter Einstellungen die Einrichtung wieder öffnen und „Projektchats suchen“ wählen. Den richtigen Chat auswählen, das automatische Laden bestätigen und auf „Verbinden“ klicken. Die Suche berücksichtigt bis zu 60 aktuelle Projektchats.
4. Über „Neu“ eine Karte anlegen. M markiert mehrere Objekte, P zeichnet und die Leertaste bewegt die Fläche. „Workspace“ öffnet die große Ansicht.

### Daten und Berechtigungen

Die lokale Tafel liegt in Workflow, die Verknüpfung und Aufträge liegen in data. Getrennte Installationen und Betriebssystemkonten verwenden, wenn mehrere Personen den PC nutzen. Wer den lokalen Server erreicht, kann auf dieses Studio zugreifen. Niemals den lokalen Port, Workflow oder data im Internet freigeben. Die lokale und die öffentliche Tafel sind getrennt. Die Auswahl eines Projektchats gilt für die lokale Installation. Die Einrichtung ersetzt keine vorhandene Zuordnung.

Der Projektchat zeigt den ausgewählten Codex-Verlauf. Der Studio-Chat ist eigenständig. Nachrichten und bestätigte Codex-Aufträge können Kontingent verwenden. Aufträge können Projektdateien verändern. Die Assistenz ist eine manuelle Übergabe an ChatGPT. Die Tokenanzeige benötigt verfügbare lokale Meldungen. Bei der Ersteinrichtung wird keine Testnachricht gesendet.

### Entwickeln und selbst hosten

Die Laufzeit verwendet Node.js-Bordmittel. Im Projektordner mit `node --test test.mjs studio-test.mjs live-test.mjs usage-test.mjs` prüfen. Browsertests benötigen zusätzlich Playwright und unter Windows Microsoft Edge. Die lokale MCP-Schnittstelle mit `node mcp.mjs` per stdio in einem vertrauenswürdigen Client starten.

Für die Browserfassung `node build-web.mjs dist /pfad/zur/AI-Studios-1.1.zip` ausführen. Ein leeres Ziel verwenden und nur dist im Stamm einer eigenen HTTPS-Domain bereitstellen. Die ZIP muss aus einer sauberen Quellkopie ohne persönliche Daten stammen. Die Webfassung benötigt keinen Node-Server. Fehlerberichte bitte nur mit reproduzierbaren Schritten und bereinigten Beispieldaten teilen.

Der Programmcode steht unter der MIT-Lizenz in LICENSE. Die enthaltenen Büro- und Figurengrafiken sind für die Veröffentlichung mit AI Studios freigegeben. Für unabhängige Nutzung der Grafiken wird hier keine gesonderte Lizenz erteilt.

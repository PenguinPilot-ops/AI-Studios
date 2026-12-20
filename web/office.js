// Both views share the same editor. Studio events and old browser boards never feed the canvas.
;(() => {
  const office = document.querySelector('#workflow')
  const workspace = document.querySelector('#board')
  const main = document.querySelector('main')
  const root = document.createElement('div')
  root.className = 'wf-editor'
  root.setAttribute('aria-label', 'Workflow bearbeiten')
  office.append(root)

  const paths = {
    mark:'M3 8V3h5 M11 3h3 M17 3h4v5 M21 11v3 M21 17v4h-5 M13 21h-3 M7 21H3v-4 M3 14v-3',
    text:'M4 8V4h16v4 M12 4v16 M8 20h8',
    group:'M3 3h18v18H3z M6 6h6v6H6z M13 13h5v5h-5z',
    align:'M3 3h18 M6 7h4v13H6z M14 7h4v9h-4z',
    tools:'M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z',
    lock:'M5 10h14v11H5z M8 10V6a4 4 0 0 1 8 0v4',
    export:'M12 2v13 M6 9l6 6 6-6 M4 15v6h16v-6',
    previous:'M15 5l-7 7 7 7',
    next:'M9 5l7 7-7 7',
    chat:'M3 4h18v13H9l-6 4z M7 9h10 M7 13h6',
    refresh:'M20 5v6h-6 M20 11a8 8 0 1 0-1.6 6',
    flow:'M3 3h7v7H3z M14 14h7v7h-7z M6.5 10v4q0 3.5 3.5 3.5h4',
    vault:'M5 8l9-6 4 2 3 12-6 6-10-3-2-4z M14 2l-3 10 4 10 M11 12l10 4',
    expand:'M9 4H4v5 M15 4h5v5 M4 15v5h5 M15 20h5v-5',
    shrink:'M4 9h5V4 M20 9h-5V4 M4 15h5v5 M20 15h-5v5',
    help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14 M12 17v.1',
    add:'M12 5v14 M5 12h14', minus:'M5 12h14',
    fit:'M8 3H3v5 M16 3h5v5 M3 16v5h5 M16 21h5v-5 M8 8h8v8H8z',
    select:'M4 3l16 10-7 1-4 7z',
    bubble:'M21 11a9 8 0 1 1-17 4l-1 6 6-2a9 8 0 0 1-6-8 9 8 0 1 1 18 0',
    box:'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2',
    note:'M4 3h16v12l-6 6H4z M14 21v-6h6 M8 8h8 M8 12h4',
    task:'M4 4h16v16H4z M8 12l3 3 5-6',
    image:'M3 4h18v16H3z M3 16l5-5 5 5 3-3 5 5 M16 9a1 1 0 1 1-2 0 1 1 0 0 1 2 0',
    connect:'M7 17L17 7 M8 18a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0 M12 5h7v7',
    brush:'M9 14C11 11 19 1 21 3s-8 10-11 12 M10 15C13 20 6 22 2 20c4-2 1-5 5-6q1-1 3 1',
    line:'M4 20L20 4 M3 19l2 2 M19 3l2 2',
    undo:'M3 10l5-5 M3 10l5 5 M4 10h10q7 0 7 6v3',
    redo:'M21 10l-5-5 M21 10l-5 5 M20 10H10q-7 0-7 6v3',
    edit:'M3 21l1-5L17 3q1-1 2 0l2 2q1 1 0 2L8 20z M14 6l4 4',
    copy:'M3 15V3h12v3 M8 8h13v13H8z',
    remove:'M3 6h18 M9 6V3h6v3 M6 6l1 15h10l1-15 M10 10v7 M14 10v7',
    close:'M5 5l14 14 M5 19L19 5'
  }
  const glyph = id => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[id]+'"/></svg>'
  const tool = (id, label, caption='', icon=id) => '<button type="button" data-do="'+id+'" title="'+label+'" aria-label="'+label+'">'+glyph(icon)+(caption?'<span>'+caption+'</span>':'')+'</button>'
  const names = {bubble:'Bubble',box:'Box',task:'Aufgabe',note:'Notiz',image:'Bild'}
  const types = Object.entries(names).map(([id,label])=>tool(id,label+' hinzufügen',label)).join('')
  const palette = ['#ffcb87','#ad95ff','#68efd2','#63bbff','#ff99c3','#ff8379','#dfecff','#343967']
  root.innerHTML = `
    <div class="wf-head">${glyph('flow')}<b>Workflow</b>
      <div class="wf-pages" role="group" aria-label="Workflow-Tafeln">
        <button id="boardPrev" type="button" aria-label="Vorherige Tafel" title="Vorherige Tafel" disabled>${glyph('previous')}</button>
        <select id="boardSelect" aria-label="Workflow-Tafel" title="Workflow-Tafel wechseln" disabled><option>Tafeln laden …</option></select>
        <button id="boardNext" type="button" aria-label="Nächste Tafel" title="Nächste Tafel" disabled>${glyph('next')}</button>
      </div>
      ${tool('chat','Chat ein- oder ausblenden','Chat')}
      ${tool('refresh','Aktualisieren','Aktualisieren')}
      ${tool('expand','Im Workspace öffnen')}
    </div>
    <div class="wf-tools" role="toolbar" aria-label="Zeichenwerkzeuge">
      ${tool('add','Karte oder Bild hinzufügen','Neu')}
      ${tool('select','Auswählen und verschieben (V)')}
      ${tool('mark','Rahmen ziehen (M)','Markieren')}
      ${tool('text','Textkarte einfügen oder bearbeiten','Text')}
      ${tool('brush','Pinsel für Freihandzeichnungen (P)','Pinsel')}
      ${tool('connect','Karten verbinden (C)','Verbinden')}
      ${tool('line','Gerade Linie (L)','Linie')}
      ${tool('image','Bild hinzufügen','Bild')}
      <button data-do="color" title="Farbe und Strichstärke" aria-label="Farbe und Strichstärke"><i></i></button>
      <div class="wf-break"></div>
      ${tool('tools','Ansicht und Export','Ansicht')}
      ${tool('undo','Rückgängig (Strg+Z)')}${tool('redo','Wiederholen (Strg+Y)')}
    </div>
    <div class="wf-surface" tabindex="0" aria-label="Zeichenfläche. Ziehen zum Verschieben, Mausrad zum Zoomen.">
      <div class="wf-empty" hidden><b>Womit möchtest du starten?</b><div>${types}</div></div>
      <div class="wf-plane"><svg class="wf-edges" width="1" height="1" overflow="visible"></svg></div>
    </div>
    <div class="wf-actions" hidden>
      <b class="wf-total"></b>
      ${tool('edit','Text bearbeiten (Enter)')}${tool('align','Ausrichten','Ausrichten')}${tool('group','Gruppe erstellen (Strg G)','Gruppe')}
      ${tool('ungroup','Gruppe auflösen','Auflösen','group')}${tool('pin','Position sperren','Sperren','lock')}
      ${tool('source','Quelle ersetzen','Quelle','refresh')}${tool('convert','Als Notiz speichern','Notiz','note')}
      ${tool('direction','Pfeilrichtung ändern','Richtung','connect')}${tool('jump','Zum Ziel springen','Zum Ziel','next')}
      ${tool('fitSelection','Auswahl einpassen (Umschalt F)','','fit')}${tool('copy','Duplizieren (Strg+D)')}${tool('remove','Auswahl löschen (Entf)')}
    </div>
    <div class="wf-zoom">
      <button class="wf-status" data-do="sync" aria-live="polite">Lädt …</button>
      <a class="wf-vault" hidden title="In Obsidian öffnen" aria-label="In Obsidian öffnen">${glyph('vault')}<span>Obsidian</span></a>
      ${tool('help','Bedienung und Tastenkürzel')}
      <div class="wf-break"></div>
      ${tool('minus','Verkleinern')}<button data-do="reset" title="Originalgröße" aria-label="Originalgröße">100 %</button>${tool('plus','Vergrößern','','add')}${tool('fit','Alles einpassen (F)')}
    </div>
    <div class="wf-info" role="status" hidden></div>
    <div class="wf-menu" data-menu="add" hidden>${types}
      ${tool('newGroup','Gruppe erstellen','Gruppe','group')}
      ${[['note','Notiz aus Tresor'],['file','Medien oder PDF'],['web','Webseite'],['folder','Ordner'],['base','Bases-Ansicht']].map(([key,title])=>tool('media-'+key,title,title,'vault')).join('')}
    </div>
    <div class="wf-menu" data-menu="align" hidden>
      ${[['left','Links'],['cx','Horizontal mittig'],['right','Rechts'],['top','Oben'],['cy','Vertikal mittig'],['bottom','Unten'],['row','Reihe'],['column','Spalte'],['grid','Raster'],['spaceX','Abstand horizontal'],['spaceY','Abstand vertikal'],['width','Gleiche Breite'],['height','Gleiche Höhe']].map(([key,title])=>tool('align-'+key,title,title,'align')).join('')}
    </div>
    <div class="wf-menu" data-menu="tools" hidden>
      ${tool('zoomPicked','Auswahl einpassen','Auswahl einpassen','fit')}${tool('snap','Am Raster einrasten','Raster einrasten','tools')}${tool('magnet','An Karten einrasten','Karten einrasten','align')}${tool('readonly','Lesemodus','Nur lesen','lock')}${tool('export','Als PNG exportieren','Als PNG exportieren')}
      ${tool('help','Tastenkürzel','Tastenkürzel')}
    </div>
    <div class="wf-menu" data-menu="direction" hidden>
      <button data-do="dir-none">— Ohne Pfeil</button><button data-do="dir-next">→ Zum Ziel</button>
      <button data-do="dir-back">← Zum Start</button><button data-do="dir-both">↔ Beidseitig</button>
      <button data-do="port-from">Start neu anheften</button><button data-do="port-to">Ziel neu anheften</button>
    </div>
    <div class="wf-menu wf-palette" data-menu="color" hidden>
      <b>Farbe</b><div>${palette.map(hex=>'<button data-ink="'+hex+'" style="background:'+hex+'" aria-label="Farbe '+hex+'"></button>').join('')}</div>
      <label>Eigene Farbe<input type="color" value="${palette[0]}"></label>
      <label>Strichstärke <output>3 px</output></label><input type="range" min="1" max="18" value="3" aria-label="Strichstärke">
    </div>
    <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden>
    <dialog class="wf-help">
      ${tool('close','Schließen')}<h2>Workflow bearbeiten</h2>
      <p><b>M</b> aktiviert den Auswahlrahmen. Ziehe um mehrere Karten, Bilder oder Zeichnungen. Mit Umschalt lassen sich Elemente ergänzen oder entfernen. Ziehe eine markierte Karte, um alle gemeinsam zu verschieben. Die Leertaste bewegt die Tafel.</p>
      <p><b>Strg A</b> wählt alles. <b>Strg G</b> gruppiert, <b>Strg Umschalt G</b> löst die Gruppe auf. <b>Alt</b> beim Ziehen kopiert. <b>Umschalt F</b> zoomt auf die Auswahl. „Ansicht“ öffnet Raster, Lesemodus und PNG-Export.</p>
      <p>Doppelklick auf eine Linie bearbeitet ihren Namen. Unter „Richtung“ wählst du Pfeilspitzen oder einen neuen Endpunkt. Danach die Zielkarte anklicken.</p>
      <p>Karten mit <b>Neu</b> oder per Doppelklick auf die Fläche anlegen. Text mit einem Doppelklick oder über das Stiftsymbol bearbeiten. Mit <b>Enter</b> abschließen, mit <b>Umschalt + Enter</b> eine neue Zeile beginnen.</p>
      <p>Ziehe eine Karte zum Verschieben oder die rechte untere Ecke zum Vergrößern. Aufgaben kannst du direkt abhaken. Wähle <b>Verbinden</b> und tippe nacheinander auf Start und Ziel oder ziehe dazwischen.</p>
      <p>Bilder per Dateiauswahl, Drag &amp; Drop oder <b>Strg + V</b> einfügen. PNG, JPEG, GIF und WebP bis 10 MiB sind möglich.</p>
      <p>Fläche mit der Maus oder einem Finger verschieben. Mit dem Mausrad oder zwei Fingern zoomen. Mit gedrückter Leertaste lässt sich die Fläche auch beim Zeichnen verschieben.</p>
      <p><b>V</b> Auswahl · <b>C</b> Verbinden · <b>P</b> Pinsel · <b>L</b> Linie · <b>F</b> Alles einpassen · <b>Esc</b> Abbrechen</p>
      <p><b>Strg + Z / Y</b> Rückgängig / Wiederholen · <b>Strg + D</b> Duplizieren · <b>Entf</b> Löschen</p>
      <p>Änderungen werden automatisch im lokalen Obsidian-Canvas gespeichert. Mit „Aktualisieren“ liest du die zuletzt gespeicherte Tafel und ihre Bilder sofort neu ein.</p>
    </dialog>
    <dialog class="wf-conflict">
      ${tool('close','Schließen')}<h2>Datei wurde geändert</h2>
      <p>Deine Änderungen sind noch in diesem Tab. Die automatische Speicherung pausiert, damit der neue Dateistand erhalten bleibt.</p>
      <p>Beim Zusammenführen bleiben beide Fassungen einer gleichzeitig geänderten Karte erhalten. Deine Kopie erscheint versetzt daneben.</p>
      <button data-do="merge">Zusammenführen</button>
      <button data-do="download">Entwurf herunterladen</button>
      <button data-do="reload">Entwurf verwerfen und Datei laden</button>
    </dialog>`
  const editor = window.createStudioEditor(root, names, glyph)
  window.studioBoard = editor.api
  function showWorkspace(large) {
    if (large === (root.parentNode === workspace)) return
    editor.commit()
    main.hidden = large
    workspace.hidden = !large
    document.querySelector('#workspace').classList.toggle('on',large)
    document.querySelector('#office').classList.toggle('on',!large)
    const toggle = root.querySelector('[data-do="expand"]')
    toggle.title = large?'Zurück ins Büro':'Im Workspace öffnen'
    toggle.setAttribute('aria-label',toggle.title)
    toggle.innerHTML = glyph(large?'shrink':'expand')
    if (large) workspace.prepend(root)
    else office.append(root)
    window.dispatchEvent(new CustomEvent('studio-workspace',{detail:{open:large}}))
    editor.resize()
  }

  window.renderWorkflow = () => { if (!main.hidden) showWorkspace(false) }
  document.querySelector('#workspace').onclick = () => showWorkspace(true)
  document.querySelector('#office').addEventListener('click',()=>showWorkspace(false))
  root.querySelector('[data-do="expand"]').onclick = () => document.querySelector(main.hidden?'#office':'#workspace').click()
  root.querySelector('[data-do="chat"]').onclick = () => window.togglePanel?.()
  document.addEventListener('keydown',e=>{
    if (e.key!=='Escape' || e.defaultPrevented || workspace.hidden || document.querySelector('dialog[open]')) return
    if (e.target.closest?.('input,textarea,[contenteditable]')) return
    e.preventDefault()
    document.querySelector('#office').click()
  })
})()


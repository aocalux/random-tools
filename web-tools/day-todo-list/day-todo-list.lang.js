const english = new URLSearchParams(location.search).get("lang") === "en";
const textLang = (key) => words[key][english ? 1 : 0];

const clockFormat = new Intl.DateTimeFormat(english ? "en-GB" : "de-DE", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
});

const dateFormat = new Intl.DateTimeFormat(english ? "en-GB" : "de-DE", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
});

const percentFormat = new Intl.NumberFormat(english ? "en-GB" : "de-DE", {
    style: "percent",
});

const words = {
    title: ["Titel", "Title"],
    tasks: ["Aufgaben", "Tasks"],
    task: ["Aufgabe", "Task"],
    add: ["+ Aufgabe", "+ Task"],
    finish: ["Liste öffnen", "Open list"],
    copy: ["Link kopieren", "Copy link"],
    infoHeading: [
        "Eine kurze Liste für deinen Tag",
        "A short list for your day",
    ],
    infoConcept: [
        "Wenn deine eigentliche To-do-Liste zu lang geworden ist, kannst du dir hier die Aufgaben für heute herauspicken. Oder du nutzt die Liste, um deinem Tag etwas Struktur zu geben, etwa mit einer kleinen Morgenroutine oder einem Plan für den Nachmittag.",
        "If your main to-do list feels too long, pick out just the tasks you want to do today. You can also use this list to give your day a bit of structure, such as a short morning routine or a plan for the afternoon.",
    ],
    infoLink: [
        "Die Aufgaben und deine Haken stecken in der URL. Jedes Abhaken legt einen neuen Stand im Browserverlauf an. Mit Zurück und Vorwärts kannst du zwischen diesen Ständen wechseln.",
        "Your tasks and checkmarks are stored in the URL. Each checkbox change adds a version to your browser history. Use Back and Forward to switch between versions.",
    ],
    name: ["Name eingeben", "Enter name"],
    changeName: ["Name ändern", "Change name"],
    namePrompt: ["Wie heißt du?", "What’s your name?"],
    color: ["Farbe", "Color"],
    noColor: ["Ohne Farbe", "No color"],
    pink: ["Pink", "Pink"],
    purple: ["Lila", "Purple"],
    red: ["Rot", "Red"],
    gray: ["Grau", "Gray"],
    green: ["Grün", "Green"],
    orange: ["Orange", "Orange"],
    clock: ["Aktuelle Uhrzeit", "Current time"],
    remind: ["Erinnere mich an Pausen", "Remind me to take breaks"],
    every: ["Alle", "Every"],
    minutes: ["Minuten", "minutes"],
    testNotification: ["Benachrichtigung testen", "Test notification"],
    testMessage: [
        "So sieht eine Pausenerinnerung aus.",
        "This is what a break reminder looks like.",
    ],
    notificationBlocked: [
        "Benachrichtigungen sind für diese Seite blockiert. Prüfe die Website-Einstellungen deines Browsers.",
        "Notifications are blocked for this page. Check your browser’s site settings.",
    ],
    notificationUnavailable: [
        "Hier kann der Browser keine Systemmeldung anzeigen. Öffne das Tool als eigene HTTPS-Seite in einem unterstützten Browser.",
        "This browser cannot show a system notification here. Open the tool as a standalone HTTPS page in a supported browser.",
    ],
    notificationPending: [
        "Für Systemmeldungen musst du Benachrichtigungen erlauben.",
        "Allow notifications to receive system alerts.",
    ],
    notificationSent: [
        "Test gesendet. Falls nichts erscheint, prüfe die Mitteilungseinstellungen und den Fokusmodus deines Geräts.",
        "Test sent. If nothing appears, check your device’s notification and Focus settings.",
    ],
    notificationSound: [
        "Ein Klick in der fertigen Liste aktiviert zusätzlich den Pausenton.",
        "Click inside the finished list to enable the break sound as well.",
    ],
    popout: ["Todo: Mini-Fenster", "Todo: Mini window"],
    popoutNext: ["Nächste offene Aufgabe", "Next open task"],
    popoutComplete: ["Alles erledigt.", "All tasks done."],
    popoutUnavailable: [
        "Bild-in-Bild ist hier nicht verfügbar.",
        "Picture-in-Picture is unavailable here.",
    ],
    normalPopup: ["Normales Fenster öffnen", "Open a normal window"],
    popupBlocked: [
        "Der Browser hat das Fenster blockiert.",
        "The browser blocked the window.",
    ],
    breakTitle: ["Zeit für eine Pause", "Time for a break"],
    breakText: [
        "Mach kurz Pause, bevor du mit der nächsten Aufgabe weitermachst.",
        "Take a short break before moving on to your next task.",
    ],
    dismissReminder: ["Schließen", "Dismiss"],
    morning: ["Guten Morgen", "Good morning"],
    afternoon: ["Guten Tag", "Good afternoon"],
    evening: ["Guten Abend", "Good evening"],
    hello: ["Hallo", "Hello"],
    fallback: ["Im neuen Tab öffnen", "Open in a new tab"],
    allowEdit: [
        "Bearbeiten in der fertigen Liste erlauben",
        "Allow editing the finished list",
    ],
    edit: ["Bearbeiten", "Edit"],
    opened: ["Liste im neuen Tab geöffnet.", "List opened in a new tab."],
    remove: ["Aufgabe entfernen", "Remove task"],
    done: ["erledigt", "done"],
    copied: ["Link kopiert.", "Link copied."],
    required: ["Füge mindestens eine Aufgabe hinzu.", "Add at least one task."],
    invalid: [
        "Dieser Link enthält keine gültige Liste.",
        "This link does not contain a valid list.",
    ],
    createError: [
        "Der Link zur fertigen Liste konnte nicht erstellt werden.",
        "Could not create the link to the finished list.",
    ],
    historyError: [
        "Die Änderung konnte nicht in den Link geschrieben werden.",
        "Could not write the change to the link.",
    ],
};

const progressMessages = [
    {
        until: 0,
        lines: [
            [
                "Heute hast du noch einiges vor. Fang mit einer Aufgabe an.",
                "You have a few things ahead of you today. Start with one task.",
            ],
            [
                "Such dir eine Aufgabe aus, mit der du gut reinkommst.",
                "Pick a task that will help you get started.",
            ],
            [
                "Dein Plan steht. Was möchtest du zuerst angehen?",
                "Your plan is ready. What would you like to tackle first?",
            ],
            [
                "Ein kleiner erster Schritt reicht für den Anfang.",
                "One small step is enough to get started.",
            ],
        ],
    },
    {
        until: 24,
        lines: [
            [
                "Der Anfang ist gemacht. Jetzt eine Aufgabe nach der anderen.",
                "You’ve made a start. Take it one task at a time.",
            ],
            [
                "Schon etwas erledigt! Der Rest hat jetzt ein bisschen weniger Gewicht.",
                "You’ve got something done already. The rest is a little lighter now.",
            ],
            [
                "Die Liste ist schon kürzer als zu Beginn.",
                "The list is already shorter than when you started.",
            ],
            [
                "Du bist im Plan angekommen. Schau, was als Nächstes gut passt.",
                "You’re underway. See what fits best next.",
            ],
        ],
    },
    {
        until: 49,
        lines: [
            [
                "Du bist gut vorangekommen. Die Hälfte rückt näher.",
                "You’re making good progress. Halfway is getting closer.",
            ],
            [
                "Ein gutes Stück ist geschafft. In deinem Tempo geht’s weiter.",
                "You’ve done a fair bit. Keep going at your own pace.",
            ],
            [
                "Da ist schon einiges abgehakt. Welche Aufgabe passt jetzt?",
                "You’ve ticked off quite a bit. Which task fits next?",
            ],
            [
                "Du hast Schwung. Nimm dir als Nächstes vor, was gerade machbar ist.",
                "You’ve got some momentum. Pick something manageable next.",
            ],
        ],
    },
    {
        until: 74,
        lines: [
            [
                "Die Hälfte ist geschafft. Eine gute Gelegenheit für eine kurze Pause.",
                "You’ve reached halfway. This might be a good time for a short break.",
            ],
            [
                "Mindestens die Hälfte ist erledigt. Der Rest wird überschaubar.",
                "At least half is done. The rest is looking manageable.",
            ],
            [
                "Du bist weit gekommen. Schau kurz, was noch offen ist.",
                "You’ve come a long way. Take a quick look at what’s left.",
            ],
            [
                "Ein großer Teil ist geschafft. Jetzt kannst du in Ruhe weitermachen.",
                "A big part is done. You can take the rest at your own pace.",
            ],
        ],
    },
    {
        until: 89,
        lines: [
            [
                "Fast am Ziel. Die Liste ist schon deutlich kürzer.",
                "Nearly there. The list is much shorter now.",
            ],
            [
                "Das meiste ist erledigt. Ein bisschen bleibt noch.",
                "Most of it is done. Just a little more to go.",
            ],
            [
                "Die letzten Aufgaben sind in Sicht.",
                "The last few tasks are in sight.",
            ],
            [
                "Du hast fast alles abgehakt. Was rundet den Plan ab?",
                "Almost everything is checked off. What will round out your plan?",
            ],
        ],
    },
    {
        until: 99,
        lines: [
            [
                "Du bist schon fast fertig. Nur noch ein kleiner Rest.",
                "You’re almost finished. Only a little remains.",
            ],
            [
                "Endspurt. Die letzten Haken fehlen noch.",
                "Final stretch. Just the last few checkmarks to go.",
            ],
            [
                "Fast alles ist geschafft. Gleich kannst du die Liste zuklappen.",
                "Almost done. You’ll be able to close the list soon.",
            ],
            [
                "Die Ziellinie ist nah. Mach den Rest in deinem Tempo.",
                "The finish line is close. Take the rest at your own pace.",
            ],
        ],
    },
    {
        until: 100,
        lines: [
            [
                "Alles erledigt. Genieß den Rest deines Tages.",
                "Everything is done. Enjoy the rest of your day.",
            ],
            [
                "Dein Plan ist geschafft. Zeit für etwas Schönes.",
                "Your plan is complete. Time for something nice.",
            ],
            [
                "Kein Punkt mehr offen. Lehn dich kurz zurück.",
                "Nothing left on the list. Take a moment to relax.",
            ],
            [
                "Der letzte Haken sitzt. Du hast deinen Plan geschafft.",
                "The final box is checked. You finished your plan.",
            ],
        ],
    },
];

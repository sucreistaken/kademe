# Teil set files

A Teil set is one part of an exam (one reading text with its tasks, one listening part, one grammar text) kept together and served whole. Sets are written as JSON files outside the repository (official and publisher material is copyrighted and never enters git) and loaded into a database with `pnpm teil:import`. This page is enough to write a valid file without having seen the code.

## Folder layout

```
<root>/<provider>/<exam>/<name>.set.json
<root>/<provider>/<exam>/media/<picture or recording>
```

Every picture and recording is named in the JSON by a path relative to the folder of the set file, for example `media/sign.png`. Absolute paths, `..` and missing files are refused before anything is written. Pictures may be png, jpg or webp (they are converted to webp). Recordings are mp3 or wav and are stored as they are.

## The set file

All fields below are required unless marked optional. Unknown fields are refused.

- `schema`: always `1`.
- `key`: the set's name in the database, lower case letters, digits, `-` and `/`, for example `official/telc-b1-test-1/lesen-3`. Importing the same key again with identical content does nothing; changed content becomes a new version and the old one is retired. Rows are never edited in place. A key whose newest version the owner wrote in the panel is not replaced by a changed file unless the import is told to (see "Editing in the panel").
- `level`: `A1`, `A2`, `B1`, `B2` or `C1` (C2 has no parts). `part`: the part id of the template, for example `L3` (reading), `H1` (listening), `SB2` (grammar), `W1` (writing), `S1` (speaking). `format`: one component of that part: `MC3`, `MATCH`, `TF`, `TFN`, `SHORT`, `SENTENCE_GAP`, `CLOZE_MC3`, `CLOZE_MC4`, `WORDBANK`, `FORM`, `TEXT`, `AUDIO` or `DIALOG` (a conversation with a scripted partner, see "DIALOG" below). `MC2` (two options) and `MC4` (four options) are no part's format; see "MC2" and "MC4" below. A set holds one format, so a part with two components (reading 3 has `TF` and `MC3`) needs two files. An official or publisher set whose format the part does not have goes into the bank unserved (see "Sets the part does not serve").
- `source`: `OFFICIAL`, `PUBLISHER`, `SCHOOL` or `AI`. `provider`: the exam provider or publisher, or `null`. `sourceRef`: `{ "file", "exam", "part", "pages"? }`, where it was read. `licenseNote`, `title`, `instruction`: free text (`instruction` is the German task instruction).
- `answerSource`: where the official key was read ("Lösungen p. 34").
- `blind` (optional): `{ "agreed": true, "solver": "name", "notes"? }`, the result of the blind solve. An `OFFICIAL` or `PUBLISHER` set without `blind.agreed` true is refused unless the import is run with `--allow-unverified`. A `DIALOG` set has no key to solve: its `blind` is written by its blind review and needs the review file beside it, for every source and without exception (see "DIALOG", "Blind review").
- `waive` (optional): item problem codes this set may keep (see "House rules"), and for an `OFFICIAL` or `PUBLISHER` set `FORMAT_NOT_IN_PART` (see "Sets the part does not serve").
- `card` (optional, `DIALOG` sets only): `{ "set": "<key>", "partnerSet"?: "<key>" }`, the imported official card a dialogue is written on (see "DIALOG").
- `stimuli`: the texts and clips the items refer to (empty for sets without any).
- `items`: the tasks, in the order they are served.

### Stimuli

`ref` (unique name the items point at), `title`, `body`, and optionally `topic`, `images` (pictures of the text), `maxPlays` (1, 2 or 3), `audio` and `speakers`.

- Reading: `body` is the text as printed, in our format (the questions and keys as printed; the book's line numbers, item numbers, page and section headings left out). Its presentation syntax (`src/lib/exam/passage-blocks.ts`): blocks are separated by one blank line, and a single line break inside a block stays a line break.
  - A block whose first line is a card heading is drawn as a card: `Text 1`, `Anzeige A`, `Kurs 2: Excel`, a lone `A`, `A: Miriam Kessler` (two or more such blocks in the text), or a lowercase `a`, `b`, `c` list (three or more, in order).
  - `### <title>` as the first line of a block: a card with that title and no letter or number disc, also alone (one reader's letter: `### Stefan, 19, Graz` followed by the letter). The `###` is never shown.
  - `Beispiel` alone or `Beispiel: <title>` as the first line of a block: the worked example, drawn as a muted card labelled "Beispiel", clearly not a question. Its solution stays a line inside it (`Lösung: Ja`).
  - Everything else is plain prose.
- Pictures of a text: `images` is a list of `{ "file": "media/x.png", "alt": "what it shows" }`, in reading order, drawn above the text. A picture may carry `"card": "<the heading line exactly as written in the body>"` (`"card": "Text 3"`, `"card": "### Umfrage 2024"`, `"card": "Beispiel"`): it is then drawn inside that card, after the card's lines (a chart that belongs to text B goes into text B). A `card` that names no card of the text (a typo, a heading that is not drawn as a card) leaves the picture above the text. Only a stimulus picture takes `card`.
- Listening: give `audio` (`{ "file": "media/clip1.mp3" }`), or `speakers` plus a `body` that is the transcript, or both. A clip with neither is refused. With a transcript and no recording the clip is imported without audio and voiced later. Transcript format: one line per turn, `Label: text`, every label declared in `speakers` (`{ "label": "Anna", "voice": "A" }`, voices `A` to `D`, one voice per speaker).

### Items

`stimulus` (a `ref`, or `null`), `type`, `skillTag`, `prompt`, `content`, `key`, and optionally `rubric`, `points` (default 1), `explanation`. `content`, `key` and `rubric` are exactly the shapes the bank uses; the examples below show one per format. A picture is written `{ "file": "media/x.png", "alt": "what it shows" }` in every place the bank holds a picture: `options[].image` of a choice item, `right[].image` of a matching item (the target text names itself by a letter, "Bild A"; an official task that numbers its pictures keeps "Bild 1" and waives `MATCH_IMAGE_NOT_LETTERED`, see "House rules"), and `images[]` of a writing or speaking task (at most two). The alt text is required.

## Whole file example

```json
{
  "schema": 1,
  "key": "official/example-publisher-b1-test-1/lesen-3-tf",
  "level": "B1",
  "part": "L3",
  "format": "TF",
  "source": "OFFICIAL",
  "provider": "example-publisher",
  "sourceRef": {
    "file": "example-b1-test-1.pdf",
    "exam": "Test 1",
    "part": "Lesen 3",
    "pages": "12-13"
  },
  "licenseNote": "Invented example, not an exam.",
  "title": "Lesen 3: Richtig oder falsch",
  "instruction": "Lesen Sie den Text und die Aufgaben. Richtig oder falsch?",
  "stimuli": [
    {
      "ref": "t1",
      "title": "Ein Tag auf dem Markt",
      "body": "Jeden Samstag kommt Frau Weber auf den Markt am Rathaus. Sie kauft Obst und Brot.",
      "topic": "Alltag"
    }
  ],
  "items": [
    {
      "stimulus": "t1",
      "type": "TRUE_FALSE_NG",
      "skillTag": "reading.detail",
      "prompt": "Richtig oder falsch?",
      "content": {
        "kind": "TFNG",
        "twoWay": true,
        "statements": [
          {
            "id": "s1",
            "text": "Frau Weber geht am Samstag auf den Markt."
          },
          {
            "id": "s2",
            "text": "Sie kauft dort Fleisch."
          }
        ]
      },
      "key": {
        "kind": "TFNG",
        "answers": {
          "s1": "R",
          "s2": "F"
        }
      }
    }
  ],
  "answerSource": "Lösungen p. 40",
  "blind": {
    "agreed": true,
    "solver": "second reader"
  }
}
```

## One item per format

`type`, `skillTag`, `prompt`, `content` and `key` of one item, with invented text. Put such an object in `items`, add `stimulus`.

Gap items (cloze and word bank): the text lives in the `prompt`. Write a marker `{{g1}}`, `{{g2}}`, ... where each gap sits; every marker needs an entry with the same id in `content.gaps` and an answer in `key.answers`, and no entry may lack its marker. Matching items: `left` are the rows the student works through, `right` the targets; `key.pairs` maps each left id to one right id. A spare target is a right entry no left id points at (the examples have one). Ids are free names, unique within the item.

### MC3 (three-option choice)

```json
{
  "type": "SINGLE_CHOICE",
  "skillTag": "reading.detail",
  "prompt": "Wann öffnet die Bibliothek am Samstag?",
  "content": {
    "kind": "CHOICE",
    "options": [
      {
        "id": "a",
        "text": "Um 8 Uhr."
      },
      {
        "id": "b",
        "text": "Um 10 Uhr."
      },
      {
        "id": "c",
        "text": "Um 12 Uhr."
      }
    ]
  },
  "key": {
    "kind": "CHOICE",
    "correct": [
      "b"
    ]
  }
}
```

### MC2 (two-option choice, a / b; stored unserved)

Some official A1 tasks offer two options instead of three. Write them as they are printed: a `SINGLE_CHOICE` item with exactly two options, in a set of format `MC2`. A choice item needs three options everywhere else; only the items of an `MC2` set may have two. No part of the template uses `MC2`, so such a set goes into the bank unserved: give the part it belongs to and `"waive": ["FORMAT_NOT_IN_PART"]` (an `OFFICIAL` or `PUBLISHER` set only; see "Sets the part does not serve"). It is served once a template correction makes `MC2` a component of that part.

```json
{
  "type": "SINGLE_CHOICE",
  "skillTag": "listening.detail",
  "prompt": "Wann beginnt der Kurs?",
  "content": {
    "kind": "CHOICE",
    "options": [
      {
        "id": "a",
        "text": "Am Montag."
      },
      {
        "id": "b",
        "text": "Am Dienstag."
      }
    ]
  },
  "key": {
    "kind": "CHOICE",
    "correct": [
      "a"
    ]
  }
}
```

### MC4 (four-option choice, a / b / c / d; stored unserved)

Digital TestDaF (Lesen 3, Hören 6) and some DSH tasks offer four options. Write them as they are printed: a `SINGLE_CHOICE` item with exactly four options, in a set of format `MC4`; the item rules take four options as they are. No part of the template uses `MC4`, so such a set goes into the bank unserved, exactly like `MC2`: give the part it belongs to and `"waive": ["FORMAT_NOT_IN_PART"]` (an `OFFICIAL` or `PUBLISHER` set only). A choice with five or more options has no format: the checker refuses it as a shape that is not built, so do not trim it to four options or write it as another format.

```json
{
  "type": "SINGLE_CHOICE",
  "skillTag": "reading.detail",
  "prompt": "Warum bleibt das Hallenbad im Juli geschlossen?",
  "content": {
    "kind": "CHOICE",
    "options": [
      {
        "id": "a",
        "text": "Das Dach wird repariert."
      },
      {
        "id": "b",
        "text": "Es kommen zu wenige Gäste."
      },
      {
        "id": "c",
        "text": "Es fehlt an Personal."
      },
      {
        "id": "d",
        "text": "Eine neue Heizung wird eingebaut."
      }
    ]
  },
  "key": {
    "kind": "CHOICE",
    "correct": [
      "c"
    ]
  }
}
```

### MATCH (matching, with a spare target)

```json
{
  "type": "MATCHING",
  "skillTag": "reading.detail",
  "prompt": "Welche Anzeige passt zu welcher Person? Eine Anzeige bleibt übrig.",
  "content": {
    "kind": "MATCHING",
    "left": [
      {
        "id": "l1",
        "text": "Anna sucht ein Fahrrad."
      },
      {
        "id": "l2",
        "text": "Ben braucht Hilfe beim Umzug."
      },
      {
        "id": "l3",
        "text": "Clara möchte Gitarre lernen."
      }
    ],
    "right": [
      {
        "id": "r1",
        "text": "A: Verkaufe gebrauchtes Rad, 80 Euro."
      },
      {
        "id": "r2",
        "text": "B: Wir tragen Kisten und Möbel."
      },
      {
        "id": "r3",
        "text": "C: Musikschule, Kurse für Anfänger."
      },
      {
        "id": "r4",
        "text": "D: Suche Mitbewohner für Altbauwohnung."
      }
    ]
  },
  "key": {
    "kind": "MATCHING",
    "pairs": {
      "l1": "r1",
      "l2": "r2",
      "l3": "r3"
    }
  }
}
```

### TF (right or wrong)

```json
{
  "type": "TRUE_FALSE_NG",
  "skillTag": "reading.detail",
  "prompt": "Richtig oder falsch?",
  "content": {
    "kind": "TFNG",
    "twoWay": true,
    "statements": [
      {
        "id": "s1",
        "text": "Das Fest findet im Park statt."
      },
      {
        "id": "s2",
        "text": "Der Eintritt kostet zehn Euro."
      }
    ]
  },
  "key": {
    "kind": "TFNG",
    "answers": {
      "s1": "R",
      "s2": "F"
    }
  }
}
```

### TFN (right, wrong or not in the text)

```json
{
  "type": "TRUE_FALSE_NG",
  "skillTag": "reading.detail",
  "prompt": "Richtig, falsch oder nicht im Text?",
  "content": {
    "kind": "TFNG",
    "statements": [
      {
        "id": "s1",
        "text": "Der Markt ist jeden Tag geöffnet."
      },
      {
        "id": "s2",
        "text": "Es gibt keine Parkplätze."
      },
      {
        "id": "s3",
        "text": "Der Markt ist sehr alt."
      }
    ]
  },
  "key": {
    "kind": "TFNG",
    "answers": {
      "s1": "R",
      "s2": "F",
      "s3": "NG"
    }
  }
}
```

### SHORT (short typed answer)

```json
{
  "type": "SHORT_TEXT",
  "skillTag": "listening.detail",
  "prompt": "Wie heißt die Straße, in der das Café liegt?",
  "content": {
    "kind": "SHORT_TEXT",
    "maxChars": 60
  },
  "key": {
    "kind": "SHORT_TEXT",
    "accepted": [
      "Bahnhofstraße",
      "Bahnhofstrasse"
    ]
  }
}
```

List every spelling the official key accepts in `accepted` (for example "24" and "vierundzwanzig"): an answer is right when it matches one of them. Case, extra spaces, a final full stop, ß written as ss and ae/oe/ue for umlauts are forgiven already (`typedMatches`, `src/lib/exam/item-scoring.ts`), so they need no entry of their own. Do not add spellings the key does not accept. A non-empty answer that matches none is listed for the teacher, who can accept it as correct; the result waits for that check only when it could change the outcome or the band.

### SENTENCE_GAP (removed sentences matched to gaps; the skill tag `reading.structure` makes it one)

```json
{
  "type": "MATCHING",
  "skillTag": "reading.structure",
  "prompt": "Welcher Satz passt in welche Lücke? Ein Satz bleibt übrig.",
  "content": {
    "kind": "MATCHING",
    "left": [
      {
        "id": "l1",
        "text": "Lücke 1"
      },
      {
        "id": "l2",
        "text": "Lücke 2"
      }
    ],
    "right": [
      {
        "id": "r1",
        "text": "Deshalb fahren viele mit dem Rad."
      },
      {
        "id": "r2",
        "text": "Am Wochenende ist es dort ruhiger."
      },
      {
        "id": "r3",
        "text": "Das Wetter war im Juli sehr schön."
      }
    ]
  },
  "key": {
    "kind": "MATCHING",
    "pairs": {
      "l1": "r1",
      "l2": "r2"
    }
  }
}
```

### CLOZE_MC3 (gaps with three choices each)

```json
{
  "type": "GAP_FILL",
  "skillTag": "grammar.cloze",
  "prompt": "Lesen Sie den Text. Wählen Sie für jede Lücke das passende Wort.\n\nLiebe Mia, ich {{g1}} gestern im Kino. Der Film war {{g2}} lustig.",
  "content": {
    "kind": "GAP",
    "gaps": [
      {
        "id": "g1",
        "choices": [
          "war",
          "bin",
          "habe"
        ]
      },
      {
        "id": "g2",
        "choices": [
          "sehr",
          "viel",
          "gern"
        ]
      }
    ]
  },
  "key": {
    "kind": "GAP",
    "answers": {
      "g1": [
        "war"
      ],
      "g2": [
        "sehr"
      ]
    }
  }
}
```

### CLOZE_MC4 (gaps with four choices each)

```json
{
  "type": "GAP_FILL",
  "skillTag": "grammar.cloze",
  "prompt": "Lesen Sie den Text. Wählen Sie für jede Lücke das passende Wort.\n\nDie Stadt, {{g1}} ich wohne, ist klein. Man kann alles zu Fuß erreichen, {{g2}} es keine Straßenbahn gibt.",
  "content": {
    "kind": "GAP",
    "gaps": [
      {
        "id": "g1",
        "choices": [
          "in der",
          "in dem",
          "in die",
          "in den"
        ]
      },
      {
        "id": "g2",
        "choices": [
          "weil",
          "obwohl",
          "damit",
          "bevor"
        ]
      }
    ]
  },
  "key": {
    "kind": "GAP",
    "answers": {
      "g1": [
        "in der"
      ],
      "g2": [
        "obwohl"
      ]
    }
  }
}
```

### WORDBANK (whole words from a shared pool; the pool is the answers plus `key.distractors`)

```json
{
  "type": "GAP_FILL",
  "skillTag": "grammar.wordbank",
  "prompt": "Lesen Sie den Text. Setzen Sie die passenden Wörter in die Lücken ein. Jedes Wort passt nur in eine Lücke, einige Wörter bleiben übrig.\n\nIm Sommer {{g1}} wir oft im See. Danach essen wir ein {{g2}} und lesen ein Buch.",
  "content": {
    "kind": "GAP",
    "gaps": [
      {
        "id": "g1"
      },
      {
        "id": "g2"
      }
    ]
  },
  "key": {
    "kind": "GAP",
    "answers": {
      "g1": [
        "schwimmen"
      ],
      "g2": [
        "Eis"
      ]
    },
    "distractors": [
      "Tisch",
      "gelb",
      "morgen"
    ]
  }
}
```

### FORM (a form with typed fields, A1 Schreiben 1)

A form is a `GAP_FILL` item with the skill tag `writing.form`: the `prompt` labels each field and marks it (`Vorname: {{f1}}`), every gap is typed (no `choices`), and `key.answers` lists every accepted spelling per field. A form has 3 to 8 fields (`FORM_GAP_COUNT`); a field with choices is refused (`FORM_GAP_CHOICES`). None of the cloze, word-bank or open-text rules apply to it.

How the prompt is shown (`formLayout`, `src/components/candidate/exam/form-layout.ts`): the first paragraph (the lines before the first blank line) is the task instruction; write it on its own and leave a blank line after it. Everything after it is the form card, line by line in the printed order. A line with a marker is a field row: its label is the text before the marker, up to a colon when there is one (`Tag der Abreise: {{f1}}`, `Nachname {{f3}}`, `Wie möchten Sie zahlen? {{f5}} (5)` all work), text after the marker stays beside the input (`(1)`), and a line with two markers gets two inputs. A line without a marker is a read-only row: the form's header (site, name, title), a given value (`Vorname: Mira`, split into label and value at a colon followed by a space) or a tick-box line (`☐`, `☑` are drawn as read-only boxes). A blank line inside the form is a small gap. Answers are stored and scored by gap id, never by position on the screen. The information the candidate copies goes into a stimulus (the info card), shown next to the form. Each field is one scored unit; the template gives it its points (2 at A1 W1). A whole set:

```json
{
  "schema": 1,
  "key": "publisher/example-publisher-a1-test-1/schreiben-1-form",
  "level": "A1",
  "part": "W1",
  "format": "FORM",
  "source": "PUBLISHER",
  "provider": "example-publisher",
  "sourceRef": {
    "file": "example-a1-test-1.pdf",
    "exam": "Test 1",
    "part": "Schreiben 1"
  },
  "licenseNote": "Invented example, not an exam.",
  "title": "Schreiben 1: Formular",
  "instruction": "Lesen Sie die Informationen. Füllen Sie das Formular aus.",
  "stimuli": [
    {
      "ref": "info",
      "title": "Lena",
      "body": "Lena Hoffmann ist 24 Jahre alt und wohnt in Bremen. Sie arbeitet in einem Café. Sie möchte einen Schwimmkurs machen, am liebsten am Abend."
    }
  ],
  "items": [
    {
      "stimulus": "info",
      "type": "GAP_FILL",
      "skillTag": "writing.form",
      "prompt": "Ihre Freundin Lena möchte im Sportverein schwimmen. Füllen Sie das Anmeldeformular für sie aus.\n\nVorname: {{f1}}\nFamilienname: {{f2}}\nWohnort: {{f3}}\nAlter: {{f4}}\nKurs: {{f5}}",
      "content": {
        "kind": "GAP",
        "gaps": [
          {
            "id": "f1"
          },
          {
            "id": "f2"
          },
          {
            "id": "f3"
          },
          {
            "id": "f4"
          },
          {
            "id": "f5"
          }
        ]
      },
      "key": {
        "kind": "GAP",
        "answers": {
          "f1": [
            "Lena"
          ],
          "f2": [
            "Hoffmann"
          ],
          "f3": [
            "Bremen"
          ],
          "f4": [
            "24",
            "vierundzwanzig"
          ],
          "f5": [
            "Schwimmen",
            "Schwimmkurs"
          ]
        }
      }
    }
  ],
  "answerSource": "Lösungen p. 20",
  "blind": {
    "agreed": true,
    "solver": "second reader"
  }
}
```

### TEXT (writing task)

```json
{
  "type": "WRITING_PROMPT",
  "skillTag": "writing.informal",
  "prompt": "Sie haben einen Freund zum Geburtstag eingeladen. Schreiben Sie ihm eine E-Mail: Wann und wo feiern Sie, was soll er mitbringen?",
  "content": {
    "kind": "WRITING",
    "minWords": 40,
    "maxWords": 60
  },
  "key": {
    "kind": "NONE"
  },
  "rubric": {
    "contentPoints": [
      "Zeit und Ort nennen",
      "sagen, was mitzubringen ist"
    ],
    "register": "informell (du)"
  }
}
```

#### Writing length

Write the length the task prints, never a number it does not print. The range above (`minWords` and `maxWords`) is for a task that gives both ends ("40 bis 60 Wörter"). The other three cases each have one shape of `content`:

- "Schreiben Sie mindestens 150 Wörter": `minWords` alone.

```json
{
  "kind": "WRITING",
  "minWords": 150
}
```

- "Schreiben Sie circa 80 Wörter" (also "etwa", "ca."): `aboutWords` alone.

```json
{
  "kind": "WRITING",
  "aboutWords": 80
}
```

- No length printed: none of the three fields.

```json
{
  "kind": "WRITING"
}
```

`maxWords` alone, or `aboutWords` together with `minWords` or `maxWords`, is refused (`WRITING_RANGE`), and so is a number below 10. The candidate sees "at least 150 words", "about 80 words" or no length line; the grader is told the same and that a "circa" length is neither a minimum nor a maximum. `OFFICIAL` and `PUBLISHER` sets keep their printed length; a `SCHOOL` or `AI` set must give exactly the part's range.

### AUDIO (speaking task, answered by recording)

```json
{
  "type": "SPEAKING_PROMPT",
  "skillTag": "speaking.introduction",
  "prompt": "Stellen Sie sich vor: Name, Herkunft, Wohnort und Hobbys.",
  "content": {
    "kind": "SPEAKING",
    "thinkSeconds": 30,
    "answerSeconds": 60,
    "maxTakes": 1
  },
  "key": {
    "kind": "NONE"
  },
  "rubric": {
    "contentPoints": [
      "Name und Herkunft",
      "Wohnort",
      "mindestens ein Hobby"
    ]
  }
}
```

A presentation task's slides are written in the prompt as one block each, `Folie 1:` (or `Folie 1: <heading>`) on
the first line, the slide's lines under it and what to say about it as a `- ` line. Two or more such blocks in a row
are drawn as one card of slides (`splitSlides` in `src/lib/exam/task-prompt.ts`); a heading line that every slide
repeats is shown once above the card, and no "cover these points" box is added under it.

#### Sub-questions (`steps`)

A monologue task that asks several questions in turn ("Wie heißen Sie? ... Wo wohnen Sie? ...") keeps one think time and one recording. Write the questions in `content.steps`, each with its own answer time: 2 to 6 steps (`SPEAKING_STEPS_COUNT`), each text at least 3 characters (`SPEAKING_STEP_TEXT`), each time a whole number from 10 to 180 seconds (`SPEAKING_STEP_TIME`), and the times add up to `answerSeconds` (`SPEAKING_STEPS_SUM`). The candidate sees one question at a time with its countdown and may move on early; the recording stops at `answerSeconds`. Dialogue turns are never written as steps. A whole set:

```json
{
  "schema": 1,
  "key": "publisher/example-publisher-a1-test-1/sprechen-1-steps",
  "level": "A1",
  "part": "S1",
  "format": "AUDIO",
  "source": "PUBLISHER",
  "provider": "example-publisher",
  "sourceRef": {
    "file": "example-a1-test-1.pdf",
    "exam": "Test 1",
    "part": "Sprechen 1"
  },
  "licenseNote": "Invented example, not an exam.",
  "title": "Sprechen 1: Sich vorstellen",
  "instruction": "Stellen Sie sich vor. Beantworten Sie die Fragen nacheinander.",
  "stimuli": [],
  "items": [
    {
      "stimulus": null,
      "type": "SPEAKING_PROMPT",
      "skillTag": "speaking.introduction",
      "prompt": "Stellen Sie sich vor. Beantworten Sie die drei Fragen.",
      "content": {
        "kind": "SPEAKING",
        "thinkSeconds": 30,
        "answerSeconds": 75,
        "maxTakes": 1,
        "steps": [
          {
            "text": "Wie heißen Sie und woher kommen Sie?",
            "answerSeconds": 25
          },
          {
            "text": "Wo wohnen Sie und mit wem?",
            "answerSeconds": 25
          },
          {
            "text": "Was machen Sie gern in Ihrer Freizeit?",
            "answerSeconds": 25
          }
        ]
      },
      "key": {
        "kind": "NONE"
      },
      "rubric": {
        "contentPoints": [
          "Name und Herkunft",
          "Wohnort und mit wem",
          "mindestens ein Hobby"
        ]
      }
    }
  ],
  "answerSource": "No key: rated by the rubric.",
  "blind": {
    "agreed": true,
    "solver": "second reader"
  }
}
```

### DIALOG (two-way speaking with a scripted partner)

The dialogue parts (A1 S3, A2 S3, B1 S3 and S4, B2 S1, S3 and S4, C1 S1 and S4) are conversations with a recorded voice that follows a fixed script. Before each turn the partner's line plays once (made in advance, never during the exam), then the candidate's answer to it is recorded. Every candidate gets the same number of turns. The next line is chosen from what the candidate said in the previous turn: the turn's alternative line when its rule matches, otherwise its default line (also when the answer could not be read in time). The teacher sees the lines that played and the answers, and the whole exchange is rated once with the `S_DIALOGUE` rubric.

A DIALOG set holds exactly one item, a `SPEAKING_PROMPT`:

- `prompt` is the card: the situation, the candidate's role and the points to cover, in German with `Sie`. Pictures of the card go in `content.images` as for any speaking task.
- `content` is a speaking task with `dialog`, what the candidate may know: `{ "partner": "Jonas", "turns": [{ "answerSeconds": 30 }, ...] }`. The turns' seconds add up to `answerSeconds`; `maxTakes` is 1; no `steps`.
- `key` is the script, which never reaches the candidate: `{ "kind": "DIALOG", "voice": "C", "turns": [...] }`, one entry per turn of `content.dialog`. Each turn has a default `line` (`{ "say": "..." }`) and at most one `alt`: `{ "line": { "say": "..." }, "when": { "any": [...], "none": [...] } }`. `voice` is one of the TTS voices `A` to `D` (`src/lib/tts.ts`).
- `rubric.contentPoints` tell the grader what a full answer does in each turn; `rubric.studentPoints` are the short German points the candidate sees.

Every DIALOG set, whatever its source, follows its part's shape (`TEIL_DIALOG_SHAPES`, `src/lib/exam/teil/dialog.ts`): the number of turns, the seconds of every turn, the preparation (`thinkSeconds`), whether a turn may have an alternative, and the words of every partner line (default and alternative). A follow-up part asks about the candidate's presentation in Sprechen 2 and is served only when that presentation was served in the same exam.

| Part | Turns | Preparation (s) | Seconds per turn | Alternatives | Words per line | Follow-up of | Template minutes |
|---|---|---|---|---|---|---|---|
| A1 S3 | 4 | 30 | 25 | yes | 3-18 | - | 6 |
| A2 S3 | 5 | 60 | 30 | yes | 4-25 | - | 7 |
| B1 S3 | 5 | 60 | 40 | yes | 5-35 | - | 7 |
| B1 S4 | 3 | 15 | 40 | no | 5-40 | S2 | 4 |
| B2 S1 | 3 | 45 | 40 | yes | 6-40 | - | 4 |
| B2 S3 | 5 | 90 | 50 | yes | 8-45 | - | 8 |
| B2 S4 | 3 | 15 | 45 | no | 6-40 | S2 | 4 |
| C1 S1 | 3 | 45 | 40 | yes | 8-50 | - | 4 |
| C1 S4 | 5 | 90 | 60 | yes | 8-55 | - | 9 |

Rules (`when`):

- The default line must fit after any reasonable answer: it is what plays when nothing matches, when the answer was empty and when the answer could not be read in time. The alternative serves one clearly different answer (a refusal, another proposal, a misunderstanding).
- Turn 1 never has an alternative (nothing was said yet), and the follow-up parts (B1 S4, B2 S4) have none at all.
- A rule matches when some `any` phrase occurs in the previous answer and no `none` phrase does. Phrases and answers are read the same way: lower case, `ä` as `ae`, `ö` as `oe`, `ü` as `ue`, `ß` as `ss`, every run of characters that are neither letters nor digits as one space. A phrase matches whole words only ("keine zeit" matches "Ich habe leider keine Zeit", not "keinen Zeitplan"); a phrase ending in `*` takes its last word as a stem ("teuer*" matches "teuer" and "teuere", not "teurer"). Use `none` for negations that flip the meaning ("nicht schlecht"). Every phrase has at least two letters or digits.

The item rules (`validate.ts`): `DIALOG_KEY` (content and script come together, with the same number of turns and a known voice), `DIALOG_TURNS_COUNT` (2 to 6 turns), `DIALOG_TURN_TIME` (a whole 10 to 120 seconds per turn), `DIALOG_TURNS_SUM`, `DIALOG_PARTNER` (a name of 1 to 40 characters), `DIALOG_LINE` (every line 3 to 400 characters), `DIALOG_RULE` (no alternative on turn 1, phrases as above), `DIALOG_WITH_STEPS`, `DIALOG_TAKES`. The set rules (`check.ts`, for every source): `DIALOG_ITEMS` (one item), `DIALOG_SHAPE` (turns, seconds, preparation and the single take as in the table), `DIALOG_BRANCH` (an alternative on turn 1 or in a part without alternatives), `DIALOG_LINE_WORDS` (a line outside the part's words), `DIALOG_CARD` (see below).

Official cards: the card itself (prompt, instruction, pictures) is imported first as its own set of the part, the usual way. The dialogue is then a second file next to the card's, outside the repository, with the card's `source`, `provider` and `sourceRef`, the same `prompt`, `instruction` and pictures, and `card: { "set": "<the card set's key>" }` (for an A/B card pair also `"partnerSet"`: the candidate gets card A, the partner's lines come from card B). An `OFFICIAL` or `PUBLISHER` dialogue without `card`, and an `AI` or `SCHOOL` dialogue with one, is refused (`DIALOG_CARD`). The turns are always written for the school, so every DIALOG item is stored as AI-written whatever the set's source. Dialogues on a card the school writes are `source: "AI"` files under `content/teil-sets/ai/<level>/`.

Official cards, checked at import: the card set (and `partnerSet`) must be in the bank with a live (APPROVED) newest version of one item, of the dialogue's level and part, and the dialogue's `prompt`, `instruction` and pictures (in order) must equal the card's exactly. Otherwise `CARD_NOT_FOUND: <key> ...` or `CARD_MISMATCH: prompt|instruction|pictures differ from <key>`. The check reads the bank also in a dry run.

Audio: a set file never holds partner audio; a line with `audioKey` or `audioMs` is refused. After the import `pnpm bank:tts` voices every line (one speaker, the script's `voice`) and writes `audioKey` and `audioMs` into the stored script; `pnpm bank:tts --dialog-only` voices the partner lines alone and leaves listening clips as they are. Each line is its own recording, content addressed like the clips: an unchanged line is never paid for twice, a line that already has audio is never overwritten, and every synthesis is an `ai_runs` row (purpose `TTS`, `inputRef` `item:<id>:turn:<k>:<DEFAULT|ALT>`, k counted from 0). A DIALOG set is not served until every line, the alternatives included, has its audio; `pnpm teil:report` shows per dialogue part "n set(s), m voiced" and lists the sets still without audio. While the dialogue stock is being written, a new invitation leaves out a dialogue part that has no servable set (the wizard names it) and includes one that has.

#### Blind review

A dialogue has no key a solver could find, so its blind solve is a review of the script by someone who has not seen the writer's notes (the writer rules, `content/teil-sets/ai/DIALOG-WRITING-RULES.md`, give the whole recipe and the reviewer's brief):

1. `pnpm -s teil:dialog-blind <set.json> --out <name>.blind.json` writes what the reviewer reads: the card, the instruction, the student points, the partner and each turn's default line with its seconds and whether it may be replaced (`branches`). Never an alternative line, a rule or the grader's points.
2. The reviewer judges the card and the lines as a whole and writes a samples file with answers a candidate at the level might give, before seeing any routing: for every turn but the last one `COOPERATIVE` and one `CONTRARY` answer (turns counted from 1); for a follow-up part (B1 S4, B2 S4) answers about at least three different presentation topics per turn (`topic`).

   ```json
   {
     "solver": "sonnet-dialog-review-b1",
     "overall": { "fits": true, "note": "Doable at A2, natural." },
     "samples": [
       { "turn": 1, "kind": "COOPERATIVE", "answer": "Ich möchte an den See fahren.", "fits": true },
       { "turn": 1, "kind": "CONTRARY", "answer": "Weiß ich nicht, entscheide du.", "fits": true }
     ]
   }
   ```

3. `pnpm -s teil:dialog-check <set.json> --samples <samples.json>` prints per answer the line that would play next (default or alternative, by the rule above) and what the answers still lack: a turn without a cooperative or a contrary answer, a follow-up turn with fewer than three topics, and every line that no answer reaches (each default and each alternative of turns 2 onwards must be reached by some answer, so every line that can play is judged). The reviewer adds answers until nothing is lacking, then marks each answer `fits` true or false (with a `note`) and sets `overall.fits`.
4. The review is agreed when nothing is lacking, every answer and the whole are judged to fit and a solver is named. Then `pnpm -s teil:dialog-check <set.json> --samples <samples.json> --record` writes `<name>.dialog-review.json` next to the set file (the routed answers, the verdicts, the solver and the set's content hash) and the `blind` block into the set file (`agreed: true`, the solver, a note). Otherwise it writes nothing and exits 1; a line that does not fit is rewritten and a fresh reviewer reviews the changed set.

The import refuses a DIALOG set, whatever its source and also with `--allow-unverified`, unless the review file next to it is an agreed review of exactly this content (same key, same content hash, every answer still routed to the line that was judged, every reachable line judged), by the solver the set's `blind` names, and `blind.agreed` is true. The refusals start with `DIALOG_REVIEW:` ("no review file next to the set", "the set changed after its review: review it again", ...). The review file is committed with the set (for an official card it stays beside the card's files outside the repository); any change to the set file except `blind` makes it stale.

A whole set (A2 Sprechen 3, written by the school). Its `blind` block stands for the one `teil:dialog-check --record` writes; the import also needs the review file beside it:

```json
{
  "schema": 1,
  "key": "ai/example/a2-s3-dialog-ausflug",
  "level": "A2",
  "part": "S3",
  "format": "DIALOG",
  "source": "AI",
  "provider": null,
  "sourceRef": {
    "file": "docs/TEIL-SETS.md",
    "exam": "Campus German",
    "part": "Sprechen 3"
  },
  "licenseNote": "Invented example, not an exam.",
  "title": "Sprechen 3: Einen Ausflug planen",
  "instruction": "Planen Sie mit Jonas einen Ausflug. Machen Sie Vorschläge und finden Sie zusammen eine Lösung.",
  "stimuli": [],
  "items": [
    {
      "stimulus": null,
      "type": "SPEAKING_PROMPT",
      "skillTag": "speaking.dialogue",
      "prompt": "Sie möchten mit Ihrem Freund Jonas am Wochenende einen Ausflug machen. Planen Sie zusammen: Wohin fahren Sie, wann treffen Sie sich und wie kommen Sie dorthin? Jonas arbeitet am Samstagvormittag und möchte nicht viel Geld ausgeben. Machen Sie Vorschläge, reagieren Sie auf Jonas und finden Sie zusammen eine Lösung.",
      "content": {
        "kind": "SPEAKING",
        "thinkSeconds": 60,
        "answerSeconds": 150,
        "maxTakes": 1,
        "dialog": {
          "partner": "Jonas",
          "turns": [
            {
              "answerSeconds": 30
            },
            {
              "answerSeconds": 30
            },
            {
              "answerSeconds": 30
            },
            {
              "answerSeconds": 30
            },
            {
              "answerSeconds": 30
            }
          ]
        }
      },
      "key": {
        "kind": "DIALOG",
        "voice": "C",
        "turns": [
          {
            "line": {
              "say": "Hallo! Ich habe am Wochenende Zeit. Wollen wir zusammen einen Ausflug machen? Wohin möchtest du fahren?"
            }
          },
          {
            "line": {
              "say": "Das klingt gut. Aber am Samstagvormittag muss ich arbeiten. Wann wollen wir uns treffen?"
            },
            "alt": {
              "line": {
                "say": "Okay, dann mache ich einen Vorschlag. Wir fahren an den See. Am Samstagvormittag muss ich aber arbeiten. Wann wollen wir uns treffen?"
              },
              "when": {
                "any": [
                  "weiß nicht",
                  "keine ahnung",
                  "keine idee",
                  "egal",
                  "entscheide du",
                  "du entscheidest"
                ]
              }
            }
          },
          {
            "line": {
              "say": "Gut, das passt mir. Wie fahren wir dorthin? Ich habe kein Auto, und ein Taxi ist mir zu teuer."
            }
          },
          {
            "line": {
              "say": "Ja, das ist eine gute Idee. Was nehmen wir zum Essen und Trinken mit?"
            },
            "alt": {
              "line": {
                "say": "Oh, du hast ein Auto? Super, dann fahren wir zusammen. Was nehmen wir zum Essen und Trinken mit?"
              },
              "when": {
                "any": [
                  "auto",
                  "mein wagen",
                  "meinem wagen"
                ],
                "none": [
                  "kein auto",
                  "ohne auto",
                  "nicht mit dem auto"
                ]
              }
            }
          },
          {
            "line": {
              "say": "Prima, dann ist alles klar. Und was machen wir, wenn es am Wochenende regnet?"
            }
          }
        ]
      },
      "rubric": {
        "contentPoints": [
          "Schritt 1: ein Ziel für den Ausflug vorschlagen",
          "Schritt 2: einen Tag oder eine Uhrzeit nennen, die für Jonas passt",
          "Schritt 3: ein günstiges Verkehrsmittel vorschlagen",
          "Schritt 4: sagen, was man zum Essen und Trinken mitnimmt",
          "Schritt 5: einen Plan für schlechtes Wetter vorschlagen"
        ],
        "register": "informell (du)",
        "studentPoints": [
          "ein Ziel vorschlagen",
          "einen Termin finden",
          "über die Fahrt sprechen",
          "auf Jonas reagieren"
        ]
      }
    }
  ],
  "answerSource": "No key: rated by the rubric.",
  "blind": {
    "agreed": true,
    "solver": "second reader"
  }
}
```

## House rules and `waive`

Every item passes the bank's checks (`validateItem`, `src/lib/exam/validate.ts`). Some of them are house rules of the school's own bank, not facts about an exam: at least 3 distractors in a word bank, one whole word per word-bank gap, distinct choices in a cloze gap, a writing task needs at least 10 words, and so on. When an official set breaks one on purpose, the set may keep it by listing the problem code in `waive` (for example `["WORDBANK_FEW_DISTRACTORS"]`); the codes are `ITEM_PROBLEM_CODES` in that file. A problem not listed still refuses the whole set. `OFFICIAL` and `PUBLISHER` sets keep their own counts, word lengths and plays. The import accepts only these two sources for now: a file with source `SCHOOL` or `AI` is refused ("not an intake source"); the template checker would bind such sets to the template's counts.

Two house rules official tasks break often:

- `SPEAKING_THINK_TIME`: the bank allows at most 300 seconds of preparation. A task with a longer printed preparation keeps it: a C1 talk with 20 minutes of preparation is `"thinkSeconds": 1200` and `"waive": ["SPEAKING_THINK_TIME"]`. The candidate's clock counts it down (20:00) like any other.
- `MATCH_IMAGE_NOT_LETTERED`: the bank's picture targets are lettered ("Bild A"). An official task that matches texts to numbered pictures keeps the numbers: write the targets `"text": "Bild 1"`, `"Bild 2"`, ... and add `"waive": ["MATCH_IMAGE_NOT_LETTERED"]`. The candidate sees each picture with its own number, in number order (not shuffled), so the numbers never clash with lettered rows such as "Text A".

## Sets the part does not serve

When two providers feed one part with different formats, the part takes one format and the other provider's sets stay in the bank unserved (spec, "Correcting the template"). Such a set is still imported, never edited: write its own `format` and the `part` it belongs to, and add `FORMAT_NOT_IN_PART` to `waive`, for example `"waive": ["FORMAT_NOT_IN_PART"]` for a true/false listening set at a part whose format is short answers. Without it the set is refused with `FORMAT_NOT_IN_PART`. Only `OFFICIAL` and `PUBLISHER` sets may do this; a `SCHOOL` or `AI` file that lists it is refused. All other checks still run (the items must be of the set's format, every clip needs a recording or a transcript, the item rules).

An unserved set is not stored with a flag: it is unserved because its format is not a component of its part in the template (`isServedTeilSet`, `src/lib/exam/teil/served.ts`). If a later template correction adds that format to the part, the set is served from then on. The import prints it as `CREATE <key> v1 (unserved: ...)`, and `pnpm teil:report` lists it under "Unserved sets", never as coverage of a part.

### One task split in two (partners)

Some official tasks ask two questions per text or clip in two formats (Goethe / ÖSD B1 Hören 1 and Goethe B2 Hören 1: per text one true/false and one a/b/c question; the DSH Hörverstehen: notes and true/false on one lecture). Such a task is imported as two sets of one level and part whose keys differ only in a trailing `-<format>` segment (`.../hoeren-1-tf` and `.../hoeren-1-mc3`, same clips). The half whose format the part serves is drawn as usual; the other half is its partner (`src/lib/exam/teil/partner.ts`) and is served with it in the same part, on the same page, each clip once, the two questions of a clip one after the other in the book's numbering (`source_ref.part`, "Aufgaben 1, 3, 5" before "Aufgaben 2, 4, 6"). A partner is never drawn on its own, needs every clip voiced like any served set, and counts as seen by its key. Scoring: the partner's units count like the drawn half's, but never lift the part above the template's maximum (`countedUnits` in `computed.ts`): B2 Hören 2 (template 10) with a 5-question half and its 5-question partner counts all 10; B1 Hören 1 (template 5) with 5 + 5 counts 5 for the 10 questions, each worth half a point.

A served set whose instruction promises more tasks per text than any of its texts holds ("Zu jedem Text lösen Sie zwei Aufgaben" with one question per clip) and that has no partner is drawn only when no other set of its component is left. `pnpm teil:audit` lists the pairs and these sets at the end of its summary.

## Commands

```
pnpm teil:import <root> --dry-run      # check everything and print what would happen, upload nothing
pnpm teil:import <root>                # write the sets (one transaction per set)
pnpm teil:report --root <root> --markdown <file>   # coverage per level and part, unserved sets, refused files with reasons
pnpm -s teil:dialog-blind <set.json> [--out <file>]                  # a dialogue's blind view for its reviewer (no database)
pnpm -s teil:dialog-check <set.json> --samples <samples.json> [--record]   # route the reviewer's answers; --record writes the agreed review
pnpm bank:tts [--dialog-only]          # voice clips and dialogue partner lines without audio (--dialog-only: the partner lines alone)
pnpm teil:dialog-audio --export <map.json>              # every voiced partner line of the live sets (set key, content hash, item, turn, audio key)
pnpm teil:dialog-audio --apply <map.json> [--dry-run]   # write that audio into the same sets imported into another database
```

Options: `--org <slug>` (default: the only organisation), `--allow-unverified` (import official sets without a blind solve), `--allow-working-db` (a database name not ending in `_teil` or `_check`; the shared `kademe` database is always refused), `--production --confirm-db=<host:port/db>` (production, for the go-live: the confirmation must equal the target of DATABASE_URL, as for `bank:topup`; `teil:import`, `teil:audit`, `teil:tts`, `teil:report` and `teil:dialog-audio` take it), `--revive` (bring back a key a teacher retired, see "AI sets"), `--overwrite-panel-edits` (replace a version the owner wrote in the panel, see "Editing in the panel"). `--dry-run` converts pictures and reads recording lengths, so it validates everything; it uploads nothing. Imported sets are `APPROVED`. They are drawn by Teil exams (a level verification or an Abschlusstest invited as a Teil exam); never by the old engines (placement, the previous level check, course test forms) or the bank screen.

`teil:report` shows per part how many live sets there are and how many of them are `SCHOOL` sets; for a dialogue part also how many are voiced, and it lists the dialogue sets still without audio.

## AI sets

Sets written for the school by a model live in the repository under `content/teil-sets/ai/<level>/` with `"source": "AI"` and are imported with the same command. Their two gates have no switch: nothing may be waived (the template binds an AI set in every field), and `blind.agreed` must be true (a separate solver agreed with the key; for a dialogue, its recorded blind review, see "DIALOG"), also with `--allow-unverified`. Dialogue writers follow `content/teil-sets/ai/DIALOG-WRITING-RULES.md`; `src/lib/exam/teil/dialog-content.test.ts` checks every dialogue file there (template, item rules, line characters, rules of 4 to 12 lower-case phrases, the recorded review). They are imported `APPROVED` and served at once; a teacher reviews them afterwards (spec ledger 7). `SCHOOL` sets are never imported from files: `teil:audit` tags them.

The review happens on the bank screen ("Teil setleri", `/exam/bank/teil`): the teacher opens each AI set as the candidate meets it, with the key filled in, and marks it fine or retires it with a reason (any set, official included, can be retired; editing is the set editor's, see "Editing in the panel"). A retired key stays retired: an unchanged file is skipped, a changed one is refused `RETIRED_BY_TEACHER` until it is imported with `--revive`, after fixing what his note names; the new version then waits for his review again.

## Editing in the panel

The owner (and a manager: whoever may approve bank content) edits any set but a dialogue on its set page ("Düzenle", `/exam/bank/teil/<set id>/edit`; spec `docs/superpowers/specs/2026-12-10-teil-set-editor.md`). He changes the instruction, each text's title and body (the passage syntax above, with a live preview drawn as the candidate sees it), each text's pictures (description, the card they sit in, removing one, adding one: converted as the import converts it), each question's text, its option, statement, row and target texts, a cloze gap's choices, a word bank's spare words, and the key. Counts, item types, points, recordings, transcripts, question pictures and the writing and speaking criteria stay as they are; a gap text keeps its gap marks. A dialogue is not edited there: its blind review covers the whole set.

Saving is an import of a changed set: the template checker and the item rules judge it as they judge a file (`decideTeilFile`), keeping the problem codes the stored version already had (its file's `waive`) and without the blind-solve gate (the owner is the reviewer). Accepted, it becomes version + 1 of the same key, `APPROVED` and drawn by new sittings at once, with `edited_by` and `edited_at`; the old version is retired and stays in the version list, where "Bu sürüme dön" writes an older version again as the newest. Started and finished sittings keep what they had: a section freezes its item ids when it starts and every served item is frozen into its response. An AI set's edited version carries the editor's review, so it does not return to the review list. A school set's edit leaves the school's own bank rows alone (the old engines and the course tests keep them) and writes Teil-only copies.

The import keeps panel edits: a changed file for a key whose newest version was written in the panel is refused `EDITED_IN_PANEL`, a file unchanged since the import the edit started from is kept (`KEEP` in the report), and `--overwrite-panel-edits` imports the file over the panel's version. `teil:audit --apply` reports an edited school set's key as already holding other rows and leaves it alone.

## The school's own bank: `pnpm teil:audit`

The existing bank (the pool and Halil Bey's course-test forms) is not imported from files: `teil:audit` reads it from the database, proposes `SCHOOL` sets (keys `school/audit/...`) and with `--apply` tags the rows into them. Tagging writes a `teil_sets` row and `teil_set_id` / `teil_order` on the set's stimuli and items, nothing else: level, status and course form stay, so placement, verification, the Zwischentest and the course tests draw exactly what they drew before (`inBankPool()` lets `SCHOOL` sets through; `--apply` compares the pool before and after and fails when it moved).

```
pnpm teil:audit [--out <dir>]     # writes teil-audit.tsv (one row per item) and teil-audit-summary.txt; default: a new folder in the OS temp dir
pnpm teil:audit --apply           # also writes the sets, one transaction per set; a second run changes nothing
```

The rules (`src/lib/exam/teil/audit.ts`): a set holds one format of one part and passes the template checker as a `SCHOOL` set (units, word range, plays, clip seconds). It joins whole pieces (a stimulus with its items of that format, or one gap text, writing or speaking task): one, two for parts made of two texts or recordings, or a row of single-question clips or signs (A1 L1, A1 H1, A1 H3, A2 H1, B1 H1). Pieces are taken in a stable order and joined first-fit. A text with more one-unit questions than the part needs serves its first ones; a question is never cut. A text or clip shorter than every part of its format at its level moves one level down. Not tagged: C2, single grammar sentences, four-option choice, C-tests, open and note gaps, picture matching in reading, "which text says ..." questions and collections of adverts in the detailed-reading parts (L3), speaking tasks that are not the monologue part's task (a dialogue needs a written DIALOG script), writing tasks whose word range is not exactly the part's. A stimulus that holds several labelled texts ("Anzeige A", "Text 1") is measured text by text against a per-text word range. Refuses a database not named `*_teil` / `*_check` unless `--allow-working-db`, and an `--out` folder inside the repository.

## Audio

A listening set can only be sat when every clip has audio. The owner's rule: a clip with a real recording plays the recording, a clip with only a transcript is voiced with Gemini TTS, a clip with neither is refused by the import.

Recordings, before the import. Nobody may trust a track list: transcribe the track locally (German, Whisper on this machine; recordings never go to an external service) and compare it with the transcript. The recording must speak the same text. When the part sits inside a longer track, cut it with ffmpeg at boundaries taken from word timestamps or silences, and transcribe the cut to confirm its first and last words. Official recordings are cut to the content, without the exam's announcements (a clip may be served in another part than the one its exam names, so "Teil 2" or "Sie hören jetzt ..." would confuse, owner 2026-12-10); `maxPlays` gives the plays the source gave. Put the clip in `media/`, name it in `audio.file` and import. The sources folder has the helpers for this (`tools/audio_match.py`: transcribe, match, plan and check cuts, check every recording a set names, check TTS clips; `tools/audio_attach.py`: copy a verified recording into `media/` and set `audio.file` and `maxPlays`; `tools/audio_status.py`: one status line per listening set; `tools/audio_batch.py`: plan, cut and check many sets, then attach). Run one Whisper process at a time: several in parallel each hold the model and the machine slows to a crawl. Whisper skips stretches after long pauses and over repeated text, so the helpers transcribe speech with the pauses taken out and recheck any stretch that comes back with too few words; a passage it still reports missing is checked again on its own before anything is called wrong. A new cut needs a new file name: the content hash covers the path, not the bytes, so a replaced file under the same name is not a new version.

Transcripts, after the import:

```
DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_teil pnpm teil:tts --dry-run   # list what would be voiced
DATABASE_URL=postgresql://kademe:kademe@localhost:5434/kademe_teil pnpm teil:tts             # voice it
```

`teil:tts` takes every listening clip of a live set that has no audio (retired versions are left alone), voices its transcript with the bank's TTS (`src/lib/tts.ts`, voices A to D) and stores the audio key, length and the script hash (`audio_source_hash`; it stays empty on a recording, which is how a TTS clip is told apart). Audio is content addressed, so a rerun never pays twice for the same script and voices: run it after every import, because a new version of a set is new rows without audio. The free quota runs out fast; the code falls back to other models, and a 429 or a long multi-speaker clip failing with 400 "tried to generate text" is fixed by running it again. Options: `--key <prefix>` (only matching sets), `--org`, `--allow-working-db`, same database rule as the import. Both commands write media to the local storage of the checkout they run in (`.storage/`); run them from the same checkout, or point `LOCAL_STORAGE_DIR` at its `.storage`. Voice a set only once its recording question is settled: a recording added later becomes a new version and the TTS clip is retired with the old one.

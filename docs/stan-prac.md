# Stan prac

Na czym stanęliśmy 11 sierpnia 2026, wieczorem. README opisuje, **jak aplikacja działa**; ten plik
opisuje, **co jest otwarte** — czego nie widać ani w kodzie, ani w historii commitów.

## Punkt odniesienia

- **`v3.31.1`** na produkcji, 398 testów przechodzi
- backup przed warstwą AI w trzech warstwach na **`v3.28.3`**, każda odtworzona i sprawdzona:
  gałąź `backup/v3.28.3-przed-warstwa-ai` i tag `v3.28.3-przed-warstwa-ai` na `origin`, archiwum
  `~/Documents/dashboard-iphone-backup-v3.28.3.tar.gz` (rozpakowane, `diff -r` czysty)
- backup przed kadencją 15 minut w trzech warstwach na **`v3.72.1`**, każda odtworzona
  i porównana: gałąź `backup/v3.72.1-przed-kadencja` i tag `v3.72.1-przed-kadencja` na `origin`,
  archiwum `~/Documents/dashboard-iphone-backup-v3.72.1.tar.gz`
- punkty pośrednie: `v3.29.0`, `v3.29.1`, `v3.30.0`, `v3.30.1`, `v3.30.2`, `v3.31.0`, `v3.31.1`

## Co doszło tego popołudnia

Trzy podsystemy, wszystkie po stronie generatora — **przeglądarka nie pobiera ani bajta więcej**.

- **Log prognoz** (`data/forecast-log.json`) — co przebieg zapisuje najniższy i średni margines
  każdej doby, liczony po godzinach 07:00–22:00, bo tylko taki zbiór nie kurczy się z upływem dnia.
- **Warstwa przyczyny** (`generationNorm.ts`) — dlaczego dana godzina jest najciaśniejsza, liczone
  z miksu wobec 30-dniowej mediany. Historia dla skryptu idzie z polami generacji, dla przeglądarki
  bez zmian.
- **Log tekstów** (`data/summary-log.json` + `scripts/teksty.ts`) — każda odpowiedź modelu, także
  odrzucona. Zasilony wstecz z historii gita: 57 tekstów.

Prompt przeszedł z wersji 26 na 32.

## Otwarte, do rozstrzygnięcia na danych

Oba czekają na dobę w logach — nie na pomysł, tylko na pomiar.

- **Etap 3: zdanie o ruchu prognozy.** Cała maszyneria zbiera; brakuje wyłącznie głębokości.
  Docelowo: „prognoza na czwartek pogarsza się trzeci przebieg z rzędu".
- **Czy dzień wiodący ma pochodzić z całego okna.** Rano argumentowałem, że nie — że karta prowadzi
  prognozą sześciodniową, czyli najmniej pewną. **Po siedmiu godzinach dane tego nie potwierdzają:**
  dziś 0 MW rozrzutu, ale najbardziej ruszyło się JUTRO (843 MW), nie dzień najdalszy (597 MW).
  Teza „im dalej, tym mniej pewne" nie broni się na tym, co mamy. Reguła została nietknięta.
- **Format trzywierszowy przy dniach z podstawami.** Układ „odpowiedź najpierw" naprawiliśmy tylko
  dla dni spokojnych. Dzień z podstawami chodzi po staremu i to on ma teraz „przywołanie" dwa razy —
  ale po przeczytaniu wygląda to na uzasadnione: ten sam stan prawny dotyczy dwóch różnych dni,
  a model sam zaznacza to słowem „również". Do obejrzenia, gdy takich dni uzbiera się kilka.

## Wiedza, której aplikacja nie zdobędzie sama

**Bywały doby z nadwyżką poniżej progu 1100 MW, w których przywołania nie ogłoszono.**
Obserwacja użytkownika, nie pomiar — i to jedyne dostępne źródło, bo PSE nie publikuje ogłoszeń
żadnym interfejsem maszynowym. Ta sama luka jest powodem, dla którego aplikacja w ogóle nie tyka
testowego okresu przywołania.

Wynika z niej rzecz, którą karta mówiła przez 11 z 72 tekstów, zanim ktoś to zauważył: **„przywołanie
powinno zostać ogłoszone" było po prostu nieprawdą.** Przepis reguluje odstępstwo — pozwala pominąć
ogłoszenie, dopóki nadwyżka trzyma próg — a poniżej progu odstępstwa nie ma. To nie to samo co
obowiązek. Stąd obecne brzmienie oparte na jednym rzeczowniku: *odstępstwo* / *bez odstępstwa*,
w obu stanach otwarte słowami „operator może ogłosić przywołanie".

## Zapisane, nienaprawiane

- **Prognoza dryfuje w dół, a pasmo zbudowane jest z wartości osiadłych.** Z logu prognoz, pięć
  dób: −635, −159, −392, −2204, −899 MW między pierwszą a ostatnią migawką. **Wszystkie pięć w tę
  samą stronę**, średnio 858 MW — 40% szerokości pasma typowego. Porównujemy więc prognozę świeżą,
  jeszcze optymistyczną, z historią prognoz już zweryfikowanych przez czas. Pięć dób to za mało,
  żeby korygować, i za dużo, żeby zignorować. Kierunki na potem: budować pasmo z prognoz o tym
  samym wyprzedzeniu (log właśnie zaczyna to umożliwiać) albo nie porównywać dób odległych w ogóle.
- **Pojedynczy skok godzinowy bywa większy niż cały dobowy dryf.** Zmierzone: doba 12.08 przesunęła
  się o 1032 MW przez 31 godzin, przy największym skoku między dwiema kolejnymi migawkami równym
  1339 MW. Dlatego etap 3 nie może porównywać dwóch migawek — musi porównywać mediany z okien
  i odzywać się dopiero, gdy przesunięcie przerasta zmierzoną skoczność danej doby.

- **„W tych dniach nie ma podstaw"** — „tych" nie wskazuje na nic, co czytelnik widzi. Wziąłem to
  dosłownie ze swojej instrukcji, więc model przepisał moje sformułowanie. Jedno słowo do zmiany,
  najlepiej przy okazji etapu 3, bo instrukcję i tak trzeba będzie wtedy tknąć.
- **Liczby zapisane słownie przechodzą walidator.** „z ostatnich trzydziestu dni" mija kontrolę, bo
  blokuje ona cyfry, nie słowa.
- **Zielony przebieg regresji wizualnej nie znaczy „bez zmian".** Opisane w README.

## Gotowa praca, która czeka na wyjęcie

**Gałąź `feat/gest-sledzacy-palec` — usunięta 13.09.2026, nie miała już nic do oddania.**
Trzymała odrzucone przeciąganie palcem (decyzja stoi) i cztery naprawy, które z gestem nie miały nic
wspólnego. Przed usunięciem sprawdzono każdą z nich w kodzie na `react`: `touchcancel` jest
obsłużony i zdejmowany wraz z resztą nasłuchów (`useTouchGestures.ts`), nasłuchy rejestruje jeden
efekt zależny od zapamiętanych callbacków, kręciołek ma **minimum widoczności liczone od startu**
zamiast płaskiej sekundy po powrocie danych (komentarz w kodzie opisuje dokładnie tamtą wadę:
„used to wait a flat second AFTER the data had already arrived"), a wyciszenie ruchu sięga wykresów
przez `useChartAnimationMs` w `chart/shared.tsx`. Wszystkie weszły niezależnie przez sierpień
i wrzesień. Gałąź była wyłącznie lokalna, nigdy nie wypchnięta.

**(Nieaktualne od 05.09.2026 — patrz sprostowanie pod tym akapitem.)** Gałąź **`proto/alerty`** (commit `fda68b7`, wypchnięta na origin) trzyma **oś doby w bloku alertów** —
pasek 24 godzin z oknami alertowymi na swoich miejscach, pod nim najostrzejsze okno w pełni, niżej
pozostałe jednowierszowo. Właściciel obejrzał ją 05.09.2026 i powiedział „kozacko to wygląda"; do
wdrożenia nie weszła tylko dlatego, że **nad kartą alertów stoi wykres rezerwy z własną osią doby,
a te dwie podziałki się nie pokrywają**: tor alertów biegnie od krawędzi karty, pole wykresu zaczyna
się dopiero za opisami osi pionowej. W kontekście całej strony czyta się to jak niedoróbka, nie jak
decyzja (dowód: `kontekst-w2-telefon.png` w materiałach z tamtego dnia).

Warunek wyjęcia: **zrównać rozpiętość toru z polem wykresu** — wspólny token odsunięcia czytany
przez `AlertsPanel.tsx` i `chart/shared.tsx` (`CHART_MARGIN` plus szerokość opisów osi Y), zamiast
dwóch niezależnych szerokości. Wtedy dwie osie doby na jednym ekranie zaczynają się bronić nawzajem,
zamiast sobie przeczyć. Reszta wariantu jest gotowa i przetestowana: obsługuje 7 okien, 1 okno,
dobę bez alertów i stan ładowania, jest o jedną trzecią niższa od listy i niesie ciężkość drugim
kanałem obok barwy (alarm wypełnia pasek na pełną wysokość, uwaga siedzi niżej).

W tej samej gałęzi leżą jeszcze dwie formy odrzucone świadomie: **tabela** (`w3` — najczystsza na
monitorze, ale gubi miękkie tło w tonie ciężkości, więc zła doba czyta się spokojniej niż jest)
i **stan sprzed zmiany** (`w1`). Wszystkie cztery przełącza atrybut `data-alerty` na `<html>`.

**Wyjęte 09.09.2026 (v3.79.0) — sama oś, wyrównana.** Właściciel wybrał wariant „oś nad obecną
listą": do dzisiejszego bloku alertów doszedł 24-godzinny pasek, a lista, Kompas, zdanie o saldzie
i etykiety marginesu zostały nietknięte. Blok „najostrzejsze okno" i przebudowa listy z prototypu
**nie** weszły.

Warunek wyjęcia okazał się większy, niż zapisano wtedy. Zmierzone przed zmianą na telefonie: pole
wykresu zaczynało się **68 px** od krawędzi ekranu w widoku Rezerwa i **81 px** w Generacji — 13 px
różnicy między dwoma widokami tej samej karty, do tego zmienne z dnia na dzień, bo `axisWidthFor`
liczyło szerokość osi z długości najdłuższej etykiety bieżącej doby (myślnik kosztuje tyle co cyfra).
Tor alertów zaczynał się na 28 px. Naprawa: `axisWidthFor()` liczy dla **stałej maksymalnej długości
6 znaków** (`"-1 000"`, `"25 000"` — siedmioznakowe nie występuje w danych PSE), a `dayAxisInset()`
w `chart/shared.tsx` jest jedynym źródłem prawdy o odsunięciu dla obu kart; wypełnienia kart
(`p-3` wykres, `p-4` alerty) siedzą tam jako nazwane stałe, pilnowane testem źródłowym
`src/__tests__/dayAxisAlignment.test.ts` — zmiana wypełnienia którejkolwiek karty psuje test zamiast
po cichu rozjeżdżać podziałki. Po zmianie zmierzone: **81 px i 359 px w obu widokach, tor identycznie**.

Skutek uboczny, sam w sobie dobry: wykres przestał **skakać w poziomie** przy zmianie doby.

**Doba na wykresie miała 23 godziny — poprawione tego samego dnia (v3.80.0).** Wyrównanie krawędzi
nie wystarczyło: właściciel zauważył, że wewnątrz obu osi ta sama godzina ląduje gdzie indziej.
Zmierzone: wykres kładł godzinę `h` na `81 + h × 12,087` px, pasek na `81 + h × 11,583`. Rozjazd
rósł z godziną — 3 px o 06:00, **9,6 px o 19:00**, 11,1 px o 22:00, czyli najbardziej tam, gdzie są
alerty. Przyczyna: Recharts kładzie pierwszą i ostatnią kategorię na krawędziach pola, więc 24
godziny (`00:00`…`23:00`) dawały **23 odstępy** na całą szerokość — wykres twierdził, że doba kończy
się o 23:00, choć ostatni odczyt opisuje blok do północy. Naprawa: `withDayEnd` w `chart/shared.tsx`
dopisuje 25. wiersz zamykający o kluczu `24:00`, kopiujący wartości z `23:00` (to nie jest wymyślanie
danych — ta liczba opisuje blok trwający do północy, więc przedłużenie jej płasko przez ten blok jest
zgodne z jej znaczeniem). Wiersz zamykający jest wykluczony z tabeli godzinowej, z dymka, z podziałki
osi i z kropek alertów, każde miejsce sprawdzone osobno i przypięte testem. Po zmianie zmierzone
w przeglądarce: **rozjazd 0 px o 06, 12, 18, 19, 20 i 22**, krok godzinowy 11,583 px na obu osiach.

Świadomie zostawione: podziałki mają różny rytm — wykres opisuje co 4 godziny, pasek co 6, żeby
domknąć dobę liczbą 24. Decyzja właściciela po obejrzeniu zrzutu.

**Sprostowanie do akapitu wyżej (05.09.2026).** Tego samego dnia, kilka commitów po zapisaniu tamtej
notatki, blok alertów przebudowano na wariant **w4** („lista dociśnięta": godziny i margines w jednej
linii, wyrównane w kolumny; `6eebb4d`, tag `v3.65.0`), a mechanizm przełączania wariantów
`data-alerty` **usunięto z kodu produkcyjnego**. Oś doby (`w2`) i tabela (`w3`) żyją wyłącznie na
gałęzi `proto/alerty` i pozostają pracą odłożoną z warunkiem wyjęcia opisanym wyżej. Notatka opisuje
więc stan, którego aplikacja już nie ma — zostawiona dla historii decyzji, nie jako opis kodu.

## Kompas Energetyczny PSE w interfejsie (05.09.2026, v3.66.0–v3.68.0)

Sygnał `pdgsz` był pobierany i parsowany od dawna, ale **wyłącznie po stronie generatora tekstu** —
docierał do czytelnika tylko wtedy, gdy model napisał o nim zdanie. Teraz ma własne miejsce.

**Gdzie:** blok w karcie alertów pod listą (nagłówek pełną nazwą, stałe zdanie „Prośba operatora do
odbiorców — to nie jest przywołanie", wiersz `godziny · słowo operatora · stopień N`), pas pod
wykresem rezerwy na tej samej osi czasu, oraz jedna linia w karcie stanu **tylko wtedy, gdy flaga
obejmuje bieżącą godzinę**.

**Barwa: magenta** `#b5179e` / `#ff70c0` (kontrast 5,86:1 i 6,75:1). Wybrana, bo jest jedynym
odcieniem, który nie jest statusem, błękitem danych, indygo progu ani szarością — i nie ma
wyuczonego znaczenia sygnalizacji świetlnej, więc zmusza do przeczytania etykiety. Trzy kanały
niebarwne: pozycja (nad osią megawaty, pod osią prośba operatora), kształt (alert to kropka, Kompas
to pasek) i tekstura (stopień 3 pełny, stopień 2 kreskowany — poziom przeżywa druk i ślepotę barw).

**Czego Kompas nie dotyka, pilnowane testami** (`src/__tests__/compassIsolation.test.ts`): koloru
paska nagłówka, liczby na odznace aplikacji, `STATUS_THEME_COLOR`. To dyscyplina jednego pytania.

**Dwie pułapki, które kosztowałyby ciszę zamiast błędu:**
1. `scripts/visual.mjs` nie miał gałęzi dla `pdgsz`, a filtr Kompasu zawiera podciąg
   `business_date ge` — zapytanie wpadłoby w fiksturę prognozy, Kompas byłby niewidoczny na
   **wszystkich** wzorcach, a testy świeciłyby na zielono. Gałąź musi stać przed tamtą, tak jak
   `poze-redoze`.
2. Aplikacja podawała zakresy do panelu alertów, ale **nie do sekcji wykresu**, więc blok pokazywał
   flagę, a pas obok był pusty. Nic tego nie łapało, bo nic nie przechodziło przez granicę
   komponentów. Wykryte tylko dlatego, że po dodaniu widocznego elementu **żaden wzorzec się nie
   zmienił** — a to jest niemożliwe. Ogniwo pilnuje teraz test w `chartSection.test.tsx`.

**Pas pod wykresem — usunięty 05.09.2026, tego samego dnia.** Właściciel po obejrzeniu: „na wykresie
to dramat, nie chcę tego". Wycofany w całości (`CompassLane` i cały przelot propa), został w historii
pod tagiem `v3.68.0`, gdyby kiedyś wracać. Kompas ma odtąd **dwa** miejsca: linię w karcie stanu, gdy
flaga obejmuje bieżącą godzinę, i blok w karcie alertów. Wniosek: sam pomysł zestawienia prośby
operatora z najciaśniejszą godziną na jednej osi był słuszny analitycznie, ale na wykresie, który jest
już gęsty od pasm i linii, dołożenie czwartej rodziny znaków nie zadziałało wizualnie.

**Zasada operacyjna stąd:** odtworzenie wzorców, które nie zmienia ani jednego pliku po dodaniu
czegoś widocznego, jest sygnałem błędu, nie sukcesu.

## Badanie przywołań — podstrona robocza (06.09.2026, v3.70.0)

Właściciel miał **testowy okres przywołania 2026-09-02 na 20:00** i pytał, czy dało się to
przewidzieć z danych. Rama regulaminowa: wezwanie musi przyjść **co najmniej 8 godzin przed**
(`NOTICE_HOURS`), więc dla 20:00 termin to 12:00 — pytanie brzmi wyłącznie, co narzędzie wiedziało
**do 12:00 dnia D**. Godzina samego wezwania (11:14:59) jest terminem regulaminowym, nie momentem
w danych, i nie należy w niej niczego szukać.

**Bezpośredniego źródła nie ma.** Cały katalog `api.raporty.pse.pl` (90 zasobów): żaden nie
publikuje okresów przywołania ani testów; jedyna fraza „rynku mocy" to stały harmonogram godzin
szczytu (`cap_market_obligation`). Jawne zdarzenia istnieją dla nas tylko w ręcznym rejestrze
`data/przywolania.json` — właściciel dostaje je bezpośrednio jako CMU.

**Archiwum `pk5l-archiwum` jest jedynym miejscem, gdzie sygnał istnieje.** PSE oddaje dziś dla
02.09 20:00 rezerwę 857 MW (świat po interwencji); wartość 1162 MW sprzed zdarzenia jest tylko
u nas. To potwierdza sens archiwum, którego nie widać w produkcie.

**Sygnałem jest stan, nie zmiana.** Obalone, żeby nie wracało:
- „aktualizacja danych na 20:00" — poranna rewizja w dół to norma (6 z 8 dób), a 02.09 miała
  z nich **najmniejszą** (−228 MW; 01.09: −854); była dobą najspokojniejszą;
- próg 1100 MW — pierwsze zejście poniżej o 20:07, po rozpoczęciu; to skutek, nie ostrzeżenie;
- pasmo 1100–1200 MW — dopasowane do jednego przypadku; 07 i 08.09 mają rezerwę poniżej 1100
  i by w nie nie weszły;
- liczba godzin z ujemnym marginesem — odstęp zero (31.08 i 01.09 też 4).

**Cztery cechy z okna decyzyjnego, każda z uzasadnieniem niezależnym od próbki:** zapas nad
1100 MW (02.09: +7, druga doba +416 — próg, według którego operator decyduje), **dwell**
(rozpiętość nieprzerwanego ciągu poniżej 1500 MW do okna decyzyjnego, teraz liczona w godzinach,
nie w liczbie odczytów: dla 02.09 ok. 17–20 h wobec 0 wszędzie indziej — trwałość niedoboru, nie
mrugnięcie), margines wieczorem D−1 (−488, jedyny ujemny),
Kompas L2 na najgorszej godzinie w wersji **aktywnej w oknie** (31.08 i 03.09 dostały flagę dopiero
po południu — liczy się wersja z chwili, nie ostatnia).

**Uczciwie: jeden przypadek pozytywny.** Każda cecha, w której 02.09 jest ekstremum, da separację
7/7 — to arytmetyka, nie wynik. Dlatego podstrona pokazuje **wartości ciągłe i percentyle**, nie
progi; werdykt liczy ekstrema, nie porównuje z liczbą dobraną po zobaczeniu danych. **Rozstrzygną
07, 08 i 09.09** — wszystkie cztery cechy strzelają tam mocniej niż 02.09 (09.09: zapas +40,
dwell dłuższy — w godzinach, przeliczone z dawnej liczby odczytów). Brak przywołania w tych dobach
= cechy za luźne; choć jedno = pierwszy niezależny dowód.
Właściciel wpisuje wynik do rejestru.

**Definicja, która o mało nie podglądnęła przyszłości.** Pierwsza wersja wybierała najgorszą godzinę po
jej *najnowszym* odczycie — dla 02.09 to 857 MW z odczytu po zdarzeniu. Poprawiona reguła: każda
godzina 12–23 ma własne okno decyzyjne i wybieramy tę z najniższą rezerwą **w jej oknie**; zdarzenie
z rejestru wymusza swoją godzinę. Bez zdarzenia 02.09 wybrałoby h19 (1141 MW) zamiast h20 (1142 MW)
— różnica 1 MW, co samo w sobie mówi, jak płaski był ten wieczór. Praca podzielona na trzech agentów
równolegle (worktree), stąd jeden tag zamiast trzech.

**Budowa, bez dotykania głównego ekranu:** generator liczy `data/badanie.json` (`src/utils/badanie.ts`,
kontrakt `badanieTypes.ts`); plik leży w `data/`, które workflow commituje, ale wdrożenie jest
bramkowane tylko `summary.json` — więc **nie ma deployu ani churnu service workera**. Podstrona
`/#badanie` (gałąź w `main.tsx`, `App.tsx` nietknięty) pobiera go z `raw.githubusercontent.com`
(CORS `*`, cache 5 min). Kompas archiwizowany odtąd w `data/kompas-archiwum/` wg wzorca
`pk5lArchive`, z jednorazowym zasileniem historią wersji z `pdgsz`.

**Zapis obserwacji przez GitHub Issues (06.09.2026).** Właściciel chce oznaczać na podstronie, co
faktycznie było w dobie: „u nas nic", test albo przywołanie z godziną i zakresem. Strona nie ma
backendu i **nie może trzymać tokenu** (zasada: token widzi wyłącznie cron-job.org). Dlatego strona
buduje gotowy link „new issue" z tytułem w stałym formacie (`src/utils/obserwacje.ts`:
`[badanie] 2026-09-07 nic` / `[badanie] 2026-09-07 20:00 test jednostka`), właściciel naciska
„Submit" zalogowany do GitHub, a generator co 15 minut czyta Issues (`GITHUB_TOKEN` z Actions,
`issues: read`) i wpisuje obserwacje do `badanie.json` — czytanie Issues jedzie w tym samym
przebiegu co reszta generatora, nie na osobnym harmonogramie, więc poszło z nim razem na kadencję
kwartalną. (Komentarz w `src/utils/obserwacje.ts` mówiący o „hourly generator" jest z tego samego
powodu nieaktualny — poza zestawem plików tej poprawki.) Rejestr ręczny ma pierwszeństwo per data.
Issues są zarazem miejscem rozmowy o dobie — „będziemy mieli o czym rozmawiać".

**Ograniczenie, którego nie da się usunąć:** „u nas nic" znaczy „nic w naszych jednostkach". Test
w jednostce innego agregatora jest dla właściciela niewidoczny, więc „nic" na dobie z alarmem to
**górne oszacowanie** fałszywego alarmu, nie dowód. Prawdziwe przywołanie całego rynku widzą wszyscy
— tam „nic" jest pewne. Kalibracja cech opiera się wyłącznie na tym, co właściciel może zobaczyć.

**Regulamin: test a okres przywołania — i korekta „nie ma źródła" (06.09.2026).**
Rozporządzenie z 19.09.2024 (Dz.U. 2024 poz. 1389) i Regulamin Rynku Mocy (pkt 16.3, 16.8):
- **Okres przywołania** (§4–§6): operator ogłasza go, gdy w bilansowaniu dobowym nadwyżka mocy
  osiągalnej netto ponad zapotrzebowanie jest **mniejsza niż wymagana**; może odstąpić, gdy nadwyżka
  **nie jest niższa niż 1100 MW** i nie widzi zagrożenia. Tylko godziny 7–22 w dni robocze. Dotyczy
  wszystkich jednostek z obowiązkiem. Ogłoszenie **≥ 8 h przed** (16.3.2.5: późniejsze uznaje się
  za niebyłe) — na stronie PSE, w rejestrze, mailem i SMS-em.
- **Testowy okres przywołania** (§12 ust. 3; 16.8): dla **wybranych** jednostek, **nie częściej niż
  raz na kwartał** na jednostkę (po wyniku negatywnym — kolejne aż do pozytywnego), **jedna
  dowolna godzina wybrana przez operatora** z 7–22, ogłoszenie ≥ 8 h przed, **tylko przez rejestr,
  mail i SMS — nie na stronie PSE** (16.8.1.3 odsyła do 16.3.2.1 pkt 2 i 3, z pominięciem pkt 1).
  Wynik pozytywny = dostarczona moc ≥ obowiązek w tej godzinie; negatywny = kara (17.2.4).
  Dostawca może sam **wnioskować o test**, gdy w dwóch pierwszych miesiącach kwartału nie było
  ani testu, ani przywołania (§13 ust. 3) — test służy demonstracji zdolności (§12 ust. 2).
- **Wniosek dla badania:** cechy z okna decyzyjnego (zapas nad 1100, margines, dwell) są
  **wprost zakotwiczone w regulaminie dla okresu przywołania**. Dla **testu regulamin nie daje
  żadnego powodu, by rezerwa miała znaczenie** — godzinę wybiera operator. Zbieżność testu 02.09
  z ciasną dobą to hipoteza o praktyce PSE (testować wtedy, gdy moc i tak jest potrzebna), nie
  reguła. Dlatego w rejestrze `kind` rozróżnia test od przywołania i oba są liczone osobno.
- **Korekta:** API nie ma źródła, ale **strona PSE ma tabelę ogłoszonych okresów przywołania**
  (`pse.pl/rynek-mocy-okresy-przywolania`, szczegóły na `purm.pse.pl`): 16 godzin, w tym
  **30.06.2026 18–22, 04.08.2026 17–19, 06.08.2026 17–22** (prawdziwe, całorynkowe) oraz
  23.09.2022, 06.11.2024. Kolumny: P_OP (zapotrzebowanie), P_RM (wymagana nadwyżka ≈ 2000 MW,
  zgodna z `req_pow_res`), W_NJRM, ΣOM, UR_JRM, α_SOM. Testów tam nie ma — zgodnie z 16.8.1.3.
  Do zrobienia: zaciągać tę tabelę do rejestru automatycznie (zdarzenia `real`); doby z sierpnia
  są sprzed archiwum (od 28.08), więc okna decyzyjnego dla nich nie odtworzymy.
- 16.3.1.1: OSP publikuje prognozy zapotrzebowania, mocy dyspozycyjnej, niedyspozycyjności,
  generacji poza rynkiem mocy i sumy obowiązków — w cyklu rocznym, miesięcznym, tygodniowym
  i dobowym. Warto sprawdzić, czy są w API pod inną nazwą niż `pk5l-wp`.

**Zastrzeżenia właściciela do badania (07.09.2026, v3.73.1).** „Widzę tylko jedną godzinę na dobę",
„nie mogę zaznaczyć godziny testu", „dane poprawiają się sporo po dodaniu eksportu/importu, dość
późno". Odpowiedź w kodzie: zakres godzin docelowych i formularza **7–21** (rozporządzenie §6: okresy
tylko w blokach 7:00–22:00; dotąd 12–23, co wykluczało poranek — 03.09 dostało 07:00 z 1813 MW);
pola godziny i zakresu w formularzu zawsze widoczne, wyszarzone przy „u nas nic"; w rozwinięciu
doby lista **innych godzin z ujemnym marginesem w ich własnym oknie**; archiwum `pk5l` ma **siódmą
kolumnę `plannedExchange`** (dedupe po `(surplus, required, plannedExchange)`, więc rewizja samego
salda też zostaje zapisana), a oś odczytów pokazuje saldo i pogrubia moment jego zmiany. Hipotezy
o wymianie nie da się sprawdzić wstecz — od 07.09 16:30 archiwum ją rejestruje; po kilku dobach
porównać skoki rezerwy (jak 07.09 o 13:19, +2700 MW) ze zmianą salda w tym samym odczycie.

**Saldo wymiany: hipoteza właściciela potwierdzona (07.09.2026, v3.74.0).** Odczyt PSE 07.09 16:32:
dziś i jutro saldo prawdziwe, zmienne co godzinę (+1,9–3,3 GW importu w szczycie); doby od pojutrza
do D+9 — stałe **−12 MW** na wszystkich godzinach, dalej 0. To placeholder sprzed rynku dnia
następnego; saldo doby D dochodzi w D−1 około 13:00 (06.09 13:19: +2700 MW dla 07.09; 01.09 13:59
dla 02.09). Rezerwa dób od pojutrza jest więc liczona **bez salda** (09.09: 49 MW na 19:00); dotąd plan
przynosił import, ale właściciel słusznie zauważył, że eksport przesunąłby ją w dół — teksty na
ekranie i dla modelu nie przesądzają kierunku ani wielkości (v3.74.1).
Wykrywanie z danych, nie z zegara: `src/utils/exchangePlan.ts` — doba ma plan, gdy 24 godziny mają
≥ 2 różne wartości salda; odczyt archiwum ma saldo, gdy |saldo| > 15 MW (`null` = sprzed kolumny
= traktowany jako planowany). Skutki: (1) podstrona — dwell liczony tylko z odczytów po saldzie
(placeholder przerywa ciąg), doby „otwarte · bez salda", odczyty „przed saldem", zdanie nad
„Przed nami"; (2) główny ekran — jedno zdanie w bloku alertów dla wybranej doby bez planu
(statusy i progi bez zmian; fikstura scen ma zmienne saldo, więc wzorce wizualne nietknięte);
(3) fakty AI — zdanie o braku salda dla takich dób, `13:00` dopuszczone w walidatorze, prompt 52.
Okno decyzyjne (12:00 dnia D) leży po dodaniu salda, więc cechy z okna są uczciwe; 02.09 dwell
19,0 h bez zmian (ciąg zaczął się po saldzie). **Pomiar po kilku dobach:** czy skok salda zawsze
przychodzi w tym samym oknie ~13:00 (archiwum od 07.09 16:30 ma kolumnę salda). **Potwierdzone
09.09, trzecim pomiarem:** 01.09 o 13:59 (dla 02.09), 06.09 o 13:19 (dla 07.09), 08.09 o 13:15
(dla 09.09) — doba D dostaje prawdziwe saldo zawsze po południu D−1, w oknie kilkunastu minut
wokół 13:00.

**Kompas na prawdziwych przywołaniach (07.09.2026, v3.75.0).** Historia wersji `pdgsz` istnieje od
06.2024, więc cechę Kompasu dało się sprawdzić na czterech prawdziwych, całorynkowych okresach
przywołania z tabeli PSE (`pse.pl/rynek-mocy-okresy-przywolania`): 06.11.2024 (16–19; jedna wersja,
PSE wtedy nie wersjonowało, h17–18 L2), **30.06.2026** (18–22: h18 L2, h19 **L3**, h20 L2, h21 L1),
**04.08.2026** (17–19: h17 L2, h18 L1 — L2 istniało od 03.08 14:00 i zostało cofnięte przed
terminem), **06.08.2026** (17–22: h17–18 L2, h19–21 L1). Wersja = aktywna 8 h przed daną godziną.

**Tło, 70 dni roboczych 01.06–06.09.2026, godziny 7–21:** L2+ w wersji aktywnej przed terminem na
jakiejkolwiek godzinie miało **16 dni**, w tym **wszystkie 3 przywołania i test 02.09** → warunek
konieczny 4/4, precyzja 4/16. Doby z flagą bez zdarzenia w naszym rejestrze: 18.06 (L3 h20–21),
24.06, 26.06, 15–17.07, 31.07, 03.08, 17–19.08, 01.09 — kandydaci do sprawdzenia u właściciela,
czy nie było wtedy testów w innych jednostkach. Flaga „L2+ w jakiejkolwiek wersji do terminu" ma
33/70 — bezużyteczna; potwierdza definicję „wersja aktywna w chwili okna". Wezwane godziny nie
zawsze są flagowane pojedynczo, dlatego cecha przechodzi z godziny docelowej na **dobę** (dowolna
godzina 7–21 w wersji aktywnej przed terminem tej godziny); `ALARM_FROM` bez zmian — Kompas jest
filtrem koniecznym, nie alarmem.

**Testy 2026 z relacji właściciela (07.09) — bez kodów jednostek, tylko daty i godziny.** Pięć dób
testowych; Kompas w wersji aktywnej przed terminem na godzinie testu, godziny L2+ w dobie, i końcowa
prognoza (po fakcie, z importem — obciążona w dół interwencją, więc tylko orientacyjnie):

| doba | godzina testu | wezwania | Kompas na h (aktywna) | L2+ w dobie | rezerwa/wymagana po fakcie |
|---|---|---|---|---|---|
| 10.06 | 20:00 (×2) i 21:00 | 10:44–11:33 | L1 / L1 | — | 2281/1810 (+471), 2601/1753 (+848) |
| 22.06 | 20:00 | 10:55 | L1 | — | 2763/1900 (+863) |
| 16.07 | 20:00 (×2) | 10:23, 10:53 | L1 | 14–16 (południe) | 3289/1824 (+1465) |
| 24.08 | 21:00 | 11:12 | L1 | — | 1449/1820 (**−371**) |
| 02.09 | 20:00 | 11:15 | **L2** | 18–20 | 857/1995 (−1138) |

**Wniosek dla testów: nie zależą od stanu systemu.** Kompas na godzinie testu flagował 1 z 5 dób;
margines po fakcie ujemny w 2 z 5. Regulamin („dowolna godzina wybrana przez operatora") jest
zgodny z danymi. Dwie prawidłowości praktyki, które dane pokazują: **testy zawsze na 20:00 lub
21:00** (szczyt wieczorny — sprawdzają moc wtedy, gdy byłaby potrzebna) i **wezwania między 10:20
a 11:35**, czyli tuż przed regulaminowym terminem. Dla prawdziwych przywołań bez zmian: 3/3 w dobach
z flagą Kompasu i z niedoborem. **Badanie przewiduje przywołania; testów nie przewidzi i podstrona
nie powinna tego obiecywać** — werdykty dla dób z `kind: test` liczą się osobno.

**Historii prognozy `pk5l-wp` w API nie ma — sprawdzone ponownie 07.09:** 24 wiersze na dobę,
każdy w ostatniej wersji; filtr po `publication_ts_utc` zwraca tylko godziny o wcześniejszej
ostatniej rewizji, nie starsze wersje. Nasze archiwum pozostaje jedynym zapisem stanu w czasie.

**Archiwum Kompasu zasilone wstecz** do 01.06.2026 (partycje 2026-05…08, ~74 tys. wierszy, ~5,3 MB,
jednorazowo; wiersze starsze wpisane przed istniejącymi, żeby „późniejsza linia wygrywa" pozostało
prawdą). Rejestr `data/przywolania.json` ma cztery prawdziwe zdarzenia (`real`, `market`, `hour` =
pierwsza wezwana godzina, zakres w notatce); doby sprzed archiwum prognozy nie mają okna
decyzyjnego i pojawiają się tylko w stopce podstrony.

**Trzecia kolumna: próba 1536 px odrzucona, zostaje 1760 px (09.09.2026, v3.76.0 → v3.76.1).**
Właściciel: „tych 3 kolumn na komputerze nie trafiłem jeszcze ani razu" — próg 110rem (1760 px) był
dobrany pod monitor 1920, a żaden MacBook tam nie sięga (14" = 1512 px, 16" = 1728 px). Próba z
96rem (1536 px) na 14" w trybie „więcej miejsca" dała kolumnę wykresu ~450 px; werdykt: „na 14 calach
słabo to wygląda, od 24 cali w górę" — **110rem wraca jako decyzja**, nie przypadek. Z próby zostały
dwie rzeczy: zakładki dób i widoków miały sztywne 34rem i przy wąskiej kolumnie nachodziły na kartę
marginesu — teraz `xl:w-full xl:max-w-[34rem]`, kurczą się z kolumną (błąd niezależny od progu); oraz
scena strażnika `laptop-light` (1536×982), która pilnuje, że laptop dostaje dwie kolumny bez
nachodzenia. Test źródłowy `tabsShrinkWithColumn` pinuje klasy i próg 110rem. Sceny 1920 bez zmian.

**Przycisk „Odśwież" znika w zwykłej przeglądarce na komputerze (09.09.2026, v3.77.0).** Właściciel:
„na Windows mnie drażni". Dane odświeżają się same co 15 min, więc przycisk nie jest o świeżość,
tylko o dostępną drogę tam, gdzie przeglądarka jej nie daje: zainstalowana aplikacja (brak F5),
ekran dotykowy (gest działa tylko od góry strony, czytnik ekranu nie zrobi gestu). Hook
`useRefreshButton`: pokazuj, gdy `display-mode: standalone`, `navigator.standalone` (Safari),
`pointer: coarse` albo `maxTouchPoints > 0`; bez `matchMedia` — pokazuj (bezpieczna strona).
**Decyzja raz, przy montowaniu, bez nasłuchu zmian mediów** — pierwsza wersja nasłuchiwała i przycisk
znikał w strażniku podczas zrzutu całej strony (Chromium chwilowo przelicza metryki urządzenia,
`pointer: coarse` przełączało się na klatkę, nasłuch chował przycisk tuż przed przechwyceniem);
realny użytkownik mógłby to zobaczyć jako miganie przy zmianie okna. Ekran błędu w `main.tsx`
zachowuje przycisk zawsze (test źródłowy `refreshButtonWiring`). Sześć wzorców pulpitu przepisanych,
dwanaście scen telefonu bez zmian.

**Adres z hashem zostaje — decyzja właściciela (06.09.2026).** Prawdziwa ścieżka `/badanie/` jest
wykonalna (drugi plik wejściowy Vite + wyjątek `navigateFallbackDenylist` w service workerze, bo
zainstalowana aplikacja przechwyciłaby nawigację i podała główny ekran), ale nie jest potrzebna.
Nie proponować ponownie.

## Kadencja 15 minut i zaległości (06.09.2026, v3.73.0)

**Co zmieniono i dlaczego.** Trzy podsystemy podniesione naraz, bo dotyczą tej samej zmiany
częstotliwości:
- `scripts/summary.ts` uruchamia się teraz **co 15 minut** — cron-job.org wywołuje
  `repository_dispatch`, a `schedule '37 * * * *'` w `summary.yml` zostaje jako **awaryjna druga
  szansa**, gdyby zewnętrzne wywołanie zawiodło.
- `forecastLog.ts` liczy ruch i ustalanie prognozy na serii **przepróbkowanej do godziny**
  (ostatnia migawka w każdej godzinie zegarowej) — dzięki temu progi `MOVEMENT_MIN_SNAPSHOTS`
  i `SETTLING_WINDOW` zachowują znaczenie „12 godzin" niezależnie od tego, ile migawek faktycznie
  wpadło w daną godzinę. Limit logu zmienił się z 72 wpisów na **okno 72 godzin** z sufitem
  400 wpisów.
- `badanie.ts` liczy **dwell w godzinach** (rozpiętość nieprzerwanego ciągu poniżej 1500 MW do
  okna decyzyjnego), a nie w liczbie wpisów — żeby doby sprzed zmiany kadencji i po niej były
  porównywalne.

**Czy baza wytrzyma.** Rotacja `data/pk5l-archiwum/` nie jest planowana — plik rośnie wyłącznie
przez dopisywanie. To świadoma decyzja: archiwum jest źródłem prawdy do liczenia trafności
narzędzia, a skracanie go odbierałoby tę możliwość. Przyrost mierzony przy poprzedniej kadencji to
ok. 1,6 MB miesięcznie (ok. 19 MB rocznie); dedupe po wartości ogranicza, o ile więcej doda
kadencja co 15 minut — szacowany mnożnik przyrostu to rzędu 1,5–3×, nie szesnastokrotny.
**(Liczba nieaktualna, i to nie tylko z powodu kadencji — zmierzone 09.09: patrz „Kadencja 15
minut — pomiary pierwszej doby" niżej, rzeczywisty przyrost wychodzi bliżej 13 MB miesięcznie.)**

**Limit Gemini.** Model jest pytany tylko przy zmianie oceny albo po 6 godzinach (`decideRun`,
`MAX_STALE_MS`), więc górna granica to 96 przebiegów generatora na dobę × 2 próby = 192 wobec
RPD 500. Dziś zmierzone 54/500 — ale przy poprzedniej kadencji co godzinę (24 przebiegi na dobę),
więc ta liczba nie odzwierciedla nowego reżimu i pomiar wymaga powtórzenia.

**Pomiary do zrobienia po 24 h od przełączenia:**
- czas trwania joba i zachowanie kolejki `concurrency: summary` przy kadencji co 15 minut —
  zmierzone 09.09, patrz „Kadencja 15 minut — pomiary pierwszej doby" niżej
- RPD i RPM Gemini w nowym reżimie — wciąż nie zmierzone
- przyrost `data/*.jsonl` i `data/badanie.json` — zmierzone 09.09, patrz sekcja niżej
- ewentualne HTTP 429 z API PSE — wciąż nie zaobserwowane ani nie sprawdzone celowo

**Zaległości, wykonane w tym samym zestawie zmian:** strzałki, Home i End w `SegmentedControl`
(roving tabindex); `role="status"` i `aria-live="polite"` na odznace statusu w
`CurrentStatusCard`; usunięcie martwych pól `text`/`textSecondary`/`warn` z `useChartColors`;
testy dla siedmiu hooków — `useOnlineStatus`, `usePersistentFlag`, `useTheme`,
`useThemeColorMeta`, `useKseDemand`, `useInstallPrompt`, `useHistory`.

**Odłożone dalej, z powodem:**
- walidator liczb słownych — leży w walidacji tekstu modelu, a lista słów-liczb odrzucałaby zwykłe
  zdania; ryzyko dla tekstu na głównym ekranie.
- **automatyczne wciąganie prawdziwych przywołań z tabeli PSE** — zaproponowane 13.09.2026,
  odłożone decyzją właściciela. Powód, dla którego wróci: dziś zdarzenia `real` wchodzą do rejestru
  **wyłącznie ręcznie** (wszystkie cztery wpisano z ręki 07.09), więc przywołanie ogłoszone jutro nie
  zostałoby przez system zauważone, a doba policzyłaby się jako cisza albo fałszywy alarm.

Wykreślone z tej listy: `proto/alerty` — warunek osi rozwiązany i wdrożony 09.09.2026 (v3.79.0
i v3.80.0); gałąź `feat/gest-sledzacy-palec` — usunięta 13.09.2026, patrz sekcja wyżej.

**PAT do cron-job.org jest bezterminowy** (zregenerowany 03.10.2026). Zmiana leży po stronie właściciela; token nie trafia
do czatu, repozytorium ani żadnego pliku. Poprzedni wygasł 28.09.2026 o 19:00 UTC i nikt go nie
odnowił na czas: do 03.10 analizę uruchamiał tylko zapasowy `schedule`, 4–5 razy na dobę zamiast
~96, więc w archiwum `pk5l` brakuje odczytów z tych pięciu dób. Awarię zgłaszał codziennie strażnik
`zapisy-podsumowania.yml` („Puls oslabl”), a strażnik świeżości pozostał zielony. Pierwsze odnowienie
03.10 dostało znów 30 dni, więc tego samego dnia token zregenerowano bez terminu ważności.
**Stan 12.10: harmonogram w cron-job.org nadal nie wywołuje GitHuba** — od 03.10 jedyne
`repository_dispatch` to dwa ręczne „Test run” (przechodzą z wartościami z formularza, także bez
„Save” i przy wyłączonym zadaniu). Dowodem naprawy jest dopiero przebieg o pełnym kwadransie.
Skutki: codzienny „Puls oslabl”, 10.10 analiza 16,7 h, doby badania od 30.09 `niepelne`.

## Kadencja 15 minut — pomiary pierwszej doby (09.09.2026)

Odpowiedź na listę „Pomiary do zrobienia po 24 h" w sekcji wyżej — pierwsza pełna doba na
kwadransach, 08–09.09.

**Czas trwania joba.** Doba 08–09.09: **95 przebiegów, 92 udane i 3 nieudane**, mediana **63 s**,
maksimum **295 s**, łącznie **101 minut** czasu Actions. Wszystkie trzy nieudane padły na kroku
zapisu do repozytorium — naprawa jest **w toku**, jako osobne zadanie, nie zrobiona przy okazji tego
pomiaru.

**Przyrost archiwum `pk5l`.** `data/pk5l-archiwum/2026-09.jsonl` waży 3,8 MB po dziewięciu dniach,
czyli około **13 MB miesięcznie** — liczba 1,6 MB podana w sekcji wyżej była błędem pomiaru, nie
tylko wartością sprzed zmiany kadencji. Linii na dobę: 8991 (06.09, jeszcze kadencja godzinowa) →
17843 (08.09, pełna doba na kwadransach), czyli około **2×, nie 4×** — dedupe po `(surplus,
required, plannedExchange)` działa. Bajty rosną szybciej niż linie, bo siódma kolumna dodana w
v3.73.1 sama coś waży i sama bywa tym, co odróżnia kolejny wiersz od poprzedniego. Archiwum Kompasu,
prowadzone tym samym mechanizmem: partycje **~1,7 MB miesięcznie** po zasileniu wstecz.

**`forecast-log.json`.** 231 kB, 268 wpisów, rozpiętość 71,1 h — poniżej sufitu 400 wpisów i w
granicach okna 72 h, więc mechanizm z poprzedniej sekcji działa zgodnie z projektem.

**`data/badanie.json`.** 121 kB.

**Saldo wymiany.** Wzorzec „doba D dostaje prawdziwe saldo po południu D−1" potwierdzony trzecim
pomiarem: 01.09 o 13:59 (dla 02.09), 06.09 o 13:19 (dla 07.09), 08.09 o 13:15 (dla 09.09) — zawsze
w oknie kilkunastu minut wokół 13:00.

**Wciąż nie zmierzone:** RPD i RPM Gemini w nowym reżimie, HTTP 429 z API PSE.

## Przegląd logów (13.09.2026) — reguła wystrzeliła pierwszy raz i się pomyliła

**Maszyneria zdrowa.** 98 przebiegów generatora na 30 godzin, **zero nieudanych** w całej pobranej
setce — poprawka zapisu z 09.09 (ponawianie, `merge=union` dla archiwów) trzyma. Mediana przebiegu
57 s, maksimum 335 s. Trzej strażnicy codziennie zielono. Strona serwuje tekst sprzed kilkunastu
minut; wdrożenie dzieje się **wewnątrz** przebiegu podsumowania, nie osobnym workflow — dlatego
„Deploy to GitHub Pages" nie ma przebiegów od 09.09 i **to nie jest awaria**.

**Pierwszy fałszywy alarm.** 09.09: cztery ekstrema na cztery — zapas −7 MW, dwell 21,5 h, margines
D−1 −1008 MW, Kompas L2. Najciaśniejszy odczyt w całym archiwum. Właściciel wpisał przez formularz
„u nas nic nie było", a tabela PSE potwierdza brak przywołania od 06.08. Bilans reguły: **1 alarm,
0 trafień, 1 fałszywy alarm, 0 przeoczeń**. Reguły **nie ruszamy** — jeden przypadek negatywny to za
mało na przestrajanie progów, i dokładnie tak samo wycofano kiedyś pasmo 1100–1200 MW.

**Poprawka salda obroniła się przy okazji.** 07 i 08.09 wyglądały groźnie, dopóki nie doszedł plan
wymiany; po nim spadły do zera ekstremów i rzeczywiście nic się nie stało. Bez niej narzędzie
pomyliłoby się trzy razy zamiast raz.

**Test 10.09 przy zerze ekstremów.** Bilans testów: 2 z 6 w ciasnych dobach. Regulamin („godzinę
testu wybiera operator") trzyma się danych coraz mocniej; podstrona słusznie liczy je poza oceną.

**Właściciel korzysta z formularza** — cztery obserwacje przez Issues w cztery doby (06, 09, 10,
11.09), w tym doby ciche. To jest silnik całego badania i działa bez przypominania.

**Pomiary po przejściu na kwadrans:** około 95 wywołań modelu dziennie wobec 54 przy kadencji
godzinowej (jedna piąta limitu dobowego) — przy 15 minutach ocena przekracza próg zaokrąglenia
prawie na każdym przebiegu. Archiwum prognozy 6,7 MB po trzynastu dniach, czyli **~15 MB
miesięcznie**. Log prób modelu urósł do 202 kB po przejściu na okno 72 h (z 45 kB przy limicie
72 wpisów) — zgodnie z projektem.

## Ceny energii pod wykresem rezerwy (15.09.2026, v3.82.0)

**Co jest na ekranie.** W widoku „Rezerwa", między wykresem a tabelą godzinową, pasek „Cena energii"
na tej samej osi doby. Doba **potwierdzona** (fiksing TGE) — linia ciągła i etykieta „potwierdzona ·
TGE". Doba **prognozowana** — **samo pasmo 10–90 %, bez linii środkowej** i etykieta „prognoza D+n ·
pewność …"; dymek też podaje zakres, nie liczbę. Kolor „Morze" (`--series-price*` w `App.css`).
Doba dobierana **po dacie**, nie po pozycji w pliku. Doba 23- lub 25-godzinna (zmiana czasu) nie
dostaje paska — lepszy brak niż godzina w złej kolumnie.

**Dlaczego pasmo zamiast linii.** 14.09 potwierdzona cena na 15.09 o 19:00 wyniosła 2242 zł/MWh, a
środek prognozy dla podobnego wieczoru ~1240 przy pasmie 695–2603. Linia środkowa podsunęłaby
spokojny wieczór dokładnie tam, gdzie czytelnik patrzy.

**Skąd dane.** `api.pradcast.pl/prices/date/{data}`, doby od dziś do D+3. Przeglądarka nie może
pytać pradcast sama (brak CORS), więc pobiera generator (`writePrices` w `scripts/summary.ts`): nie
częściej niż raz na godzinę (znacznik `data/ceny-last-fetch.json`), w cichym `try/catch`, z
`User-Agent` projektu (domyślny UA curla dostaje 403). Wynik: `public/ceny.json` — `changedAt`
zmienia się tylko przy zmianie danych, więc cichy odczyt nie wyzwala wdrożenia. Doby potwierdzone
trafiają do `data/ceny-archiwum/RRRR-MM.jsonl`, bo pradcast trzyma historię godzinową tylko ~tydzień.

**Klucz.** Kod działa anonimowo; sekret `PRADCAST_API_KEY` (Actions) dodaje się nagłówkiem
`X-API-Key`, gdy tylko istnieje. Klucz nigdy w repozytorium, pliku ani czacie.

**Licencja.** Regulamin pradcast §6 wymaga zgody na użycie komercyjne. Decyzja właściciela z 14.09:
projekt prywatny i niekomercyjny. Pod paskiem dopisek o źródle.

**Ceny a przywołania — odpowiedź z danych: nie odróżniają.** Percentyl szczytu wieczornego 17–22
wśród 76 dni roboczych lata: przywołania 0,83–0,92, fałszywy alarm 09.09 **0,79**, test 10.09
**0,93**. Kolumna „szczyt ceny 17–22" na podstronie badania **odłożona**, aż archiwum się uzbiera.

**Znane, nieruszane:**
- generator liczy daty w UTC — między 00:00 a 02:00 czasu polskiego „dziś" to wczoraj (dotyczy też
  cen; istniało wcześniej);
- deduplikacja archiwum cen patrzy tylko na bieżącą partycję miesiąca — na przełomie miesiąca możliwy
  nieszkodliwy duplikat;
- skala paska: szczyt powyżej ~2860 zł/MWh przeskakuje od razu do 4000 (okrągłe tysiące wygrały z
  gęstością — obejrzane i zaakceptowane);
- kontrast błękitu rezerwy z indygo progu (ΔE 10,8 w jasnym, 5,7 CVD w ciemnym) ratuje przerywana
  linia progu.

**Wzorce wizualne** przepisane dwa razy, osobnymi commitami: raz za pasek (wyższe strony, nowa scena
`ceny-prognoza-light`), raz za aktualizację do macOS 27 (wygładzanie pogrubionego tekstu, układ bez
zmian). Etykiet osi cen w jsdom nie da się sprawdzić testem (brak pomiaru tekstu) — pilnują ich
sceny monitorowe.

**Agent od paska zatrzymał się w połowie** (drugi raz w projekcie, pierwszy przy osi doby) — szkic
przejęty i dokończony ręcznie; wyłapane przy tym dwa błędy: pasek brał zawsze pierwszą dobę z pliku
i leżał pod tabelą godzinową zamiast pod wykresem.

## Odcień ceny, duże ekrany, rezerwa pod zerem (15.09.2026, v3.83.0)

**Jednostka w nagłówku.** „Cena energii (zł/MWh)", tak jak „Rezerwa mocy (MW)" — etykieta nad polem
wykresu wyglądała na zabłąkaną. Przy dużym tekście etykieta prognozy przechodzi pod tytuł.

**Odcień „Morze" według ceny.** Właściciel porównał z pradcast.pl, który koloruje godziny od zieleni
do czerwieni. Przyjęty wariant: **jeden odcień**, jaśniej tanio, intensywniej drogo — bez czerwieni,
bo czerwień i żółć znaczą w tej samej karcie Alarm i Uwaga. Skala **bezwzględna**: ≤ 250 zł/MWh
najjaśniej, ≥ 1500 najmocniej (`PRICE_SHADE_LOW/HIGH` w `PriceStrip.tsx`). Tokeny
`--series-price-low/high`; tani koniec ~3:1 do tła (jasny 3,0, ciemny 3,3). W ciemnym motywie
„drogo" jest jaśniej, stąd podpis „intensywniej = drożej", nie „ciemniej". Gradient SVG mapuje się na
obrys każdego znaku osobno, więc stopnie liczone są w kotwicach wewnątrz zakresu; płaski zakres
dostaje kolor jednolity (gradient na obrysie o zerowej wysokości nic nie maluje).

**Duże ekrany.** Zrzut właściciela z 27 cali: trzy kolumny w środkowych ~60% szerokości, etykiety
11 px. Powyżej 125rem (2000 px) rośnie rozmiar główny strony:
`clamp(100%, (100vw − 4rem) / 120, 150%)` — cała strona w rem skaluje się razem, łącznie z szerokością
osi (`axisWidthFor` czyta rozmiar główny) i paskiem cen (wysokość w rem). Poniżej 2000 px bez zmian.
Scena `szeroki-2560` w strażniku. Znane: przeciągnięcie okna przez 2000 px aktualizuje szerokość osi
dopiero przy następnym renderze wykresu. Pusty dół prawych kolumn — osobny temat, nieruszany.

**Rezerwa pod zerem.** Oś była przypięta do [0, max]; przy ujemnej rezerwie (17.09: −800 MW) Recharts
sam rozciągał wykres w dół bez etykiet, a pasmo alarmu kończyło się ostrą krawędzią na zerze. Teraz
tylko w takie doby `niceScaleRange`, pasmo alarmu sięga dna wykresu. Zwykłe doby nadal `niceScale` —
bez zmiany o piksel. Mutacja przywracająca `domain={[0, max]}` przeżywa, bo jest równoważna (Recharts
i tak rozszerza domenę do etykiet); pilnowane są skala i dno pasma.

**Wzorce wizualne:** sceny z paskiem skasowane i zapisane od nowa (zmiana palety). Przy równoległym
buildzie pięć niezwiązanych testów padło na limicie 10 s, a scena prognozy zgubiła kartę OZE —
powtórka bez obciążenia czysta. Wniosek: testów i strażnika nie puszczać razem z buildem.

## Wyższy pasek cen, węższa oś na telefonie (15.09.2026, v3.84.0)

**Pasek cen na monitorze.** Od 80rem wysokość `clamp(6.5rem, 14vh, 11rem)` (klasa `.price-strip-h`
w `App.css`) — ok. ćwierć wykresu rezerwy; przy 6.5rem pod wykresem na pół ekranu czytał się jak płaska
kreska. Telefon bez zmian.

**Oś Y na telefonie.** Właściciel: z lewej strony wykresów za dużo pustego miejsca. Prototyp z
etykietami **wewnątrz** wykresu (jak Giełda w iOS, +57 px) — **odrzucony**: „słabo to wygląda"
(etykiety nachodziły na krzywe). Wdrożona węższa kolumna: poniżej 48rem `axisWidthFor()` = 42 px
zamiast 57 (najdłuższa etykieta „25 000" ≈ 38 px przy 11 px; do 4 px wchodzi w margines karty, stąd
`.recharts-surface { overflow: visible }` tylko na telefonie). Pole wykresu i oś doby w alertach
zaczynają się na 66 px (było 81) — zmierzone. Przy prototypie wyszło, że `mirror` w Recharts nie
rezerwuje szerokości osi — gdyby wrócić do tego pomysłu, godziny trzeba przesuwać `padding` na osi X.
Znane: po obrocie telefonu szerokość osi dopasuje się przy następnym renderze wykresu i alertów.

## Duże ekrany w Safari (15.09.2026, v3.84.1)

Właściciel: na 27 calach w Safari „bez zmian" mimo v3.83.0; `innerWidth` = 2560. W WebKit (Playwright)
rozmiar główny wynosił **13 px**: `html { font: -apple-system-body }` z sekcji Base (Dynamic Type dla
iOS) stoi w pliku po regule 125rem i skrót `font` zeruje `font-size`. Chromium nie zna słowa kluczowego
i porzuca deklarację — dlatego strażnik i moje zrzuty (Chromium) pokazywały działające skalowanie.
Poprawka: reguła na `:root` (wyższa specyficzność). WebKit 2560 px: 20,8 px, treść 2496 px.

**Wniosek:** zmiany zależne od rozmiaru głównego sprawdzać także w WebKit — Playwright ma go
zainstalowanego od 15.09 (`npx playwright install webkit`).

**v3.84.2 — powiększenie ograniczone wysokością.** Po v3.84.1 na 27 calach trzeba było przewijać ~300 px
(„ze skrajności w skrajność"). Pomiar w WebKit na żywych danych: przy 2560 × 1300 strona mieści się do
15 px, od 16 px już nie — ok. `innerHeight / 84`. Reguła: `max(13px, min((100vw − 4rem) / 120, 100vh / 86,
1.5rem))`. Wynik: 2560 × 1300 → 15,1 px, 2560 × 1440 → 16,7 px, oba bez przewijania. Znane: w dni z wieloma
alertami i Kompasem lewa kolumna jest wyższa (scena `szeroki-2560`: ~190 px przewijania przy 1440).

**Otwarte:** w Safari na Macu poniżej 2000 px rozmiar główny to nadal 13 px (w Chrome 16), więc
laptop i 1920 px wyglądają o ~20% mniej, a trzy kolumny wchodzą od ~1430 px. Do decyzji właściciela.

## Słupki godzinowe cen (15.09.2026, v3.85.0)

Właściciel: odcień ceny z v3.83 „zlewa się kompletnie". Przyczyna: dwa stopnie barwy na linii 2 px — za
mało powierzchni i za mała rozpiętość. Cztery warianty narysowane na cenach z 15–17.09 (obecny, słupki,
linia z wypełnieniem, linia z paskiem koloru); wybrane **słupki godzinowe** („rekomendacja kozak").

- **Doba potwierdzona:** 24 słupki, każdy przez całą godzinę (cena dotyczy 19:00–20:00), w kolorze swojej
  ceny. Skala **pięciostopniowa**, bezwzględna: stopień 0 = 250 zł/MWh, 4 = 1500+ (`--series-price-0..4`,
  `rampAt` w `PriceStrip.tsx`). W ciemnym motywie droższe = jaśniejsze.
- **Prognoza:** bez słupków — pasmo p10–p90 wypełnione tą samą skalą (krycie 0,75), krawędzie od stopnia 2
  w górę, gradient w układzie wykresu (`userSpaceOnUse`), więc kolor na danej wysokości = kolor tej ceny.
- **Dlaczego nie `<Bar>` z Recharts:** seria słupkowa przełącza oś kategorii na skalę pasmową i przesuwa
  godziny na środek przedziału — pasek rozjechałby się z wykresem rezerwy. Słupki rysuje `PriceShading`
  z `usePlotArea()`: godzina h zaczyna się dokładnie w h/24 pola. Dymek zasila niewidoczna linia.
- Mutacje: 8 sond, dwie przeżyły pierwsze podejście (przesunięcie o pół godziny, pełna wysokość) — test
  sprawdza teraz lewy/prawy brzeg pola i stanie na linii zera.

**v3.85.1 — najazd na słupek.** Pomysł właściciela: słupki jak w OZE, prognoza z linią. Doba potwierdzona:
brak linii kursora, najechany słupek dostaje obwódkę w kolorze tekstu z odstępem w kolorze tła (bez
odstępu ciemna obwódka ginęła na najciemniejszym, wieczornym słupku). Prognoza: linia kursora jak dotąd.
Przy okazji naprawione: Recharts wybiera wiersz **najbliższy** kursorowi, a wiersze stały na początku
godzin — prawa połowa słupka 19:00 pokazywała 20:00. Doba potwierdzona ma teraz wiersz co 5 minut
(`fineRows`, pełne godziny zachowują klucz, więc siatka i etykiety bez zmian), błąd ≤ 2,5 min.
Sprawdzone w Chromium i WebKit: kursor na 85% słupka 19:00 → obwódka 19, dymek 19:00–20:00.

## Pasek u góry i ustawienia (15.09.2026, v3.86.0)

Właściciel: „ustawienia są lekki pazdzież oraz ten pasek u góry". Agent projektowy (Opus) zrobił
diagnozę na żywych danych i po trzy warianty; właściciel wybrał rekomendacje i kazał wdrażać bez
akceptacji. Wdrożenie: dwóch agentów (Opus) w osobnych worktree, scalanie ręczne. Punkt powrotu:
`v3.85.1-przed-ustawieniami` (gałąź, tag, archiwum — sprawdzone).

**Błędy znalezione w diagnozie (nie gust):**
- Pasek miał `sticky`, ale rodzic `overflow-x-hidden` to psuł — po przewinięciu pasek i zębatka znikały.
  Teraz `overflow-x: clip` (z `@supports`; Safari < 16 zostaje przy hidden).
- Zębatka biała na zielonym/pomarańczowym; kropka połączenia tego samego koloru we wszystkich stanach.
- Ładowanie mówiło trzy razy „Brak danych"; błąd — trzy razy to samo.
- Ustawienia rozwijały się w pulpicie (spychały go o 377 px), dwa sposoby zapisu, „Reset" bez treści.

**Pasek (wariant A):** półprzezroczysty materiał (`--material`, `--material-solid`), kolor statusu tylko
w kapsułce i linii 3 px pod paskiem, zębatka w kolorze akcentu, opis zawsze „Najbliższe godziny…".
Ładowanie: szara kapsuła ze spinnerem; błąd: „Offline · Brak połączenia z PSE" z „Ponów".
`prefers-reduced-transparency` i `prefers-contrast: more` → pełna powierzchnia. `theme-color`: dwa
metatagi pod motyw systemowy, ręczny motyw nadpisuje. Treść paska wyrównana z kartami (zmierzone).

**Ustawienia (wariant 1):** poniżej 48rem arkusz od dołu (przyciemnienie, pulpit się cofa, przeciąganie
w dół ze sprężyną i rzutem, Gotowe / Escape / stuknięcie w tło); od 48rem panel boczny 28rem pod
paskiem, bez przyciemnienia, pulpit się nie przesuwa. Kolejność: progi marginesu (≤, skala z bieżącym
marginesem) → wygląd → aplikacja (przywrócenie 500 i 300 MW, „Jak dodać do ekranu głównego", wersja).
Zapis automatyczny: po 700 ms bez pisania albo po opuszczeniu pola; błąd pod polem. Walidacja ostrzejsza
(tylko cyfry, Uwaga > Alarm); `useSettings` przepuszczał `NaN` i gubił jeden z dwóch zapisów w jednym
takcie — naprawione. Usunięte `NotificationBanner` i `InstallButton` (nic już z nich nie korzysta).

**Scalanie:** konflikt w `App.css` zostawił niezamknięty `@media (prefers-contrast: more)` — wspólny `}`
po konflikcie zamykał blok ustawień. Wyłapane przy przeglądzie, nie przez build (Lightning CSS
nie zgłosił błędu). Brama po scaleniu: 1167 testów w 80 plikach.

**Strażnik wizualny:** wszystkie wzorce przepisane. Po przebudowie oczekiwanie po wczytaniu 700 ms
czasem łapało nienarysowaną serię — podniesione do 1200 ms, po przełączeniu dnia 900 ms. Znane:
`tomorrow-light` raz na kilka przebiegów daje 0,603% różnicy (zawsze tę samą), do zbadania.

**Nie sprawdzone:** prawdziwy iPhone (rozmycie, cofanie pulpitu, obszar pod wycięciem), VoiceOver,
Windows, gest przeciągania w WebKit.

## „Na tle 30 dni": dni robocze z roboczymi (15.09.2026, v3.86.1)

Pytanie właściciela, jak liczone jest pasmo, ujawniło niezgodność: opis pod „?" twierdził, że dni robocze
i wolne mają osobne pasma, a kod wrzucał wszystkie 30 dni kalendarzowych do jednego koszyka. Teraz
`sameDayKind` (`utils/history.ts`): dzień roboczy porównywany jest z dniami roboczymi, weekend i święto
(`isWorkingDay` z `callPeriod.ts`) — z dniami wolnymi. Opis podaje liczbę dni, na których stoi pasmo.

**Na żywych danych, 15.09 (wtorek), 19:00:** mediana −19 → −120 MW, górna granica pasma +1085 → +701 MW.
Weekendy zawyżały górę pasma o ~400 MW; dzisiejsze +965 MW wypadało „typowo", a na tle dni roboczych
jest powyżej typowego zakresu.

**Jak liczone (dla przyszłych pytań):** okno to 30 dób od dziś −30 do wczoraj, kroczące raz na dobę,
niezależne od wybranej zakładki; pamięć przeglądarki do północy. Dla każdej godziny: margines
(rezerwa − wymagana) z każdej doby → p10 / mediana / p90, minimum 3 próbki. API PSE trzyma tylko
ostatnią wersję planu, więc historia to **ostateczne** plany tamtych dób, a linia wybranego dnia —
bieżąca prognoza.

Strażnik wizualny tej zmiany nie widzi (jego historia nie różnicuje dni) — pilnują testy jednostkowe
i 5 sond mutacyjnych.

**v3.86.2 — data z zakładki, nie z danych.** Przegląd kodu (/code-review) wyłapał: rodzaj dnia brany był
z `dayData[0].businessDate`. Gdy plan wybranego dnia nie był jeszcze pobrany lub opublikowany, daty nie
było — pasmo liczyło się ze wszystkich 30 dni, a opis dalej twierdził „dni robocze (30)". Teraz `App`
przekazuje `businessDate` wybranej zakładki (dziś + przesunięcie) do `ChartSection` i `HistoryChart`
(i do paska cen). Test dnia bez danych + sonda mutacyjna.

## Moduł „Z branży" (17.09.2026, v3.87.0)

Wiadomości branżowe na komputerze: karta pod Analizą AI i panel z prawej, ten sam co Ustawienia.
Telefon bez zmian — karta ma `hidden xl:block`, więc poniżej 80rem nie istnieje.

**Dlaczego serwer, nie przeglądarka.** Prawie żaden kanał RSS nie wysyła nagłówków CORS, więc
strona nie może ich czytać. Kanały czyta generator (`scripts/news.ts`), zapisuje
`public/news.json` — dokładnie ta sama droga, którą chodzą ceny.

**Co sprawdzone na żywych kanałach 17.09.** Dziewięć kanałów, wszystkie odpowiedziały 200:
PSE Komunikaty OSP i Aktualności (Atom), URE, CIRE energetyka i gazownictwo, Wysokie Napięcie
(pełny i kategoria „sieci"), Energetyka24, wnp.pl Energia.

Pominięte i dlaczego: BiznesAlert i Rynek Infrastruktury blokują automaty w `robots.txt`;
TGE, PAP i e-petrol nie mają publicznego kanału albo stawiają ścianę na boty; kanały URE 424
i 497 to całe archiwum od 1998 (1,5 MB).

**Reguły treści wzięte z tego, co naprawdę przyszło**, nie wymyślone:
- wnp.pl „Energia" dało 17.09 pięć wpisów spoza branży na osiem (kurs dolara, rynek metali,
  górnictwo w Kanadzie), więc wnp i Energetyka24 przechodzą przez filtr słów branżowych;
- URE ma wpisy zatytułowane tylko „Komunikat" — pomijane, bo z tytułu nic nie wynika;
- PSE opublikowało ten sam komunikat o zawieszeniu łączenia rynków 14.09 i 15.09 — z duplikatu
  zostaje nowszy (klucz po znormalizowanym linku i tytule);
- kropka na końcu tytułu spada, ale nie po skrócie: „w 2025 r." zostaje, bo pierwsza wersja
  ucinała to do „w 2025 r";
- okno 3 dni, dla Regulacji 14 (tam osiem wpisów sięga dwóch tygodni), najwyżej 8 na kategorię.

**Parser napisany ręcznie, bez biblioteki.** `fast-xml-parser` pociągnął osiem pakietów
(m.in. `anynum`, `is-unsafe`, `xml-naming`) do zadania z prawem zapisu do repozytorium, przy
trzech zależnościach produkcyjnych całej aplikacji. Potrzebne są trzy pola z dziewięciu znanych
kanałów, więc `src/utils/newsFeed.ts` czyta je sam, a fikstury to prawdziwe kanały z 17.09.

**Data bez strefy to czas warszawski.** wnp.pl pisze „Thu, 17 Sep 2026 18:06:44" i ma na myśli
18:06 w Polsce; przesunięcie liczone przez `Intl` dwukrotnie, żeby granica czasu letniego nie
przestawiła godziny. CIRE deklaruje „GMT" i tego nie dało się potwierdzić — strona artykułu nie
otwiera się bez przeglądarki. Jeśli godziny CIRE okażą się przesunięte o dwie godziny, to jest
pierwsze miejsce do sprawdzenia.

**Wygląd — pięć rund makiet z właścicielem** (artefakt „Karta »Z branży«"), przegląd UX/UI
agentem ze skillami apple-design, emil-design-eng i animate. Odrzucone po drodze: zakładki
kategorii (wyglądały jak przełącznik wykresu i chowały trzy czwarte treści), karta pod przyciskiem
„Odśwież" (poza ekranem), przycisk „Z branży" w pasku („uruchamianie go jest z dupy"), odsunięcie
pulpitu w lewo (ucina oś wykresu), znacznik „rynek mocy" (odrzucony w ostatniej rundzie).

Przyjęte: karta pod Analizą AI (2 wiersze na laptopie, 4 na monitorze), panel z prawej, przy
otwarciu **przygaszenie pulpitu pod paskiem** (12% w jasnym, 36% w ciemnym) o kryciu równym
postępowi panelu. Ustawienia zostają bez przygaszenia — tam zmiana progu musi być od razu
widoczna na wykresie; tu wiadomości są czytaniem obok i klik w przygaszenie zamyka panel, nie
przełączając dnia pod spodem.

**Panel ma własną pętlę ruchu**, nie hook wyjęty z `SettingsPanel`: tamten komponent obsługuje też
arkusz na telefonie, przeciąganie i cofanie strony, a przeróbka go dla panelu otwieranego z karty
na komputerze to ryzyko bez zysku. Wspólna jest fizyka (`sheetPhysics.ts`) i wartości sprężyn.

**Czas w karcie to czas pobrania** („stan 19:49"), po 4 h dopisek „nieaktualne", po 12 h karta
znika — jak Analiza AI. „Nowe od ostatniej wizyty" to licznik w nagłówku i pogrubienie tytułu,
bez niebieskiej kropki: ten sam niebieski oznacza na wykresie linię „Dostępna" i znacznik „teraz".
Wizyta kończy się **zamknięciem panelu**, nie zobaczeniem karty.

**Zmierzone na żywych danych 17.09** (1920×1080): karta y 569–800, czyli mieści się nad dolną
krawędzią; na laptopie 1536×982 y 611–738, też nad krawędzią (makieta zakładała 539–658 — realna
Analiza AI jest wyższa). Przygaszenie potwierdzone pomiarem piksela: biel 255 → 224.

**Strażnik wizualny:** dwie nowe sceny z otwartym panelem (`wiadomosci-laptop`,
`wiadomosci-monitor`), wzorce scen komputerowych przepisane. Przy okazji: `generation-light`
różniło się od swojego wzorca **także bez tej zmiany** — scena przewija stronę o 23 px, a zrzut
całej strony inaczej składa przyklejony nagłówek. Sprawdzone porównaniem HEAD i zmian w osobnym
worktree: piksel w piksel identyczne, więc wzorzec przepisany bez szukania winy w module.

**Telefon to osobny etap.** Aplikacja ma gotowy wzorzec (arkusz od dołu, przygaszenie, cofnięcie
strony), ale decyzja czeka na makietę.

## Układ kafli w Ustawieniach (17.09.2026, v3.88.0)

Nowa sekcja „Układ (komputer)”: wysokość wykresu w trzech krokach i przełączniki widoczności
pięciu kart. Telefon bez zmian.

**Pomiar, który ukształtował całą funkcję.** Panel Ustawień (28rem przy prawej krawędzi) zakrywa
w całości prawą kolumnę na 1536 px i trzecią kolumnę na 1920 px. Użytkownik **nie widzi**, co robi
przełącznik w chwili przełączania. Dlatego podgląd układu w panelu nie jest ozdobą, tylko jedynym
kanałem zwrotnym — i dlatego odpadło przeciąganie kafli: przeciągałoby się coś niewidocznego.

**Etap 0, refaktor bez zmiany zachowania.** Szerokość kolumny wykresu to jego wysokość razy 1,6,
ale wysokość siedziała w `App.css`, a mnożenie w klasie Tailwind w `App.tsx` — trzymane w zgodzie
na oko, z komentarzem proszącym o to następnego czytelnika. Teraz obie liczby biorą się z
`--chart-vh`, a siatka ma własną klasę `.dash-grid`. Dowód: strażnik wizualny bez różnicy na
wszystkich 22 scenach.

**Odpowiedź na pytanie właściciela „może za dużo dajemy do edycji”.** Z sześciu dołożonych
pomysłów została jedna rzecz, i to bez żadnej kontrolki:
- **zapamiętana zakładka wykresu** — to trwałość, nie ustawienie (nowy `usePersistentChoice`,
  ten sam prymityw obsługuje krok wysokości wykresu);
- **stała skala osi Y** odrzucona: sztywne 0–8000 MW obcina dane przy dużym wietrze;
- **pasek cen wł./wył.** odłożone: dubluje dźwignię, którą już mamy (wysokość wykresu);
- **kompas PSE wł./wył.** odrzucone: to jedyny wiersz mówiący głosem operatora;
- **wyłączanie pojedynczych źródeł wiadomości** odrzucone: sześć przełączników, a efekt odwrotny
  do zamierzonego — karta bierze po jednej pozycji z kategorii, więc wyłączenie serwisu robi pustą
  pozycję;
- **własna liczba wierszy w „Z branży”** odrzucona: dubluje regułę, która działa sama (laptop
  pokazuje co innego niż monitor).

**Twarda granica na przyszłość:** sekcja nie może przekroczyć 8 wierszy interaktywnych, a ostatni
przełącznik musi być widoczny razem z podglądem przy oknie 982 px. Dziś sekcja ma 7 kontrolek.

**Zmierzone na żywo (17.09).** Laptop 1536×982: 442/707, 511/817, 589/943 px (wysokość wykresu /
szerokość kolumny) — dokładnie jak w planie. Monitor 1920×1080: 486/778, 562/896 oraz **648/896**
przy „wysokim”. Ostatnia liczba to rzecz, której nie było widać na makiecie: **przy trzech
kolumnach kolumna wykresu nie ma już miejsca, żeby się poszerzyć**, bo pozostałe dwie stoją na
swoim maksimum 30rem. „Wysoki” podnosi wtedy tylko wysokość. Opis w ustawieniach mówi o tym wprost
(„o ile zostaje na to miejsce”).

**Górny limit wysokości wykresu podniesiony razem z wyborem.** `CHART_BOX` miał `xl:max-h-[36rem]`
(576 px przy korzeniu 16 px), więc „wysoki” (648 px) był przycinany i poszerzał kolumnę, nie
podnosząc wykresu — proporcja 1,6 przestawała się zgadzać. Limit przeniesiony do `App.css` jako
`--chart-max` i przy „wysokim” wynosi 42rem.

**Stany niemożliwe wykluczone brakiem kontrolki, nie walidacją.** Kolumny wykresu nie ma na
liście, więc nie da się oderwać alertów od wykresu ani zostawić pustego ekranu. Jedyny zły stan,
który dało się skonfigurować — pusta kolumna rezerwująca 24–30rem — jest zwijany przez `data-cols`
na siatce. Przycisk „Odśwież” ma własną komórkę i wędruje do ostatniej widocznej kolumny, a przy
wszystkich kartach ukrytych schodzi pod kolumnę wykresu.

**Telefon gwarantowany konstrukcją, nie porównaniem zrzutów.** Wszystkie nowe reguły CSS stoją
wyłącznie w `@media (min-width: 80rem)`, opakowania kart mają poza nim `display: contents`, a
sekcja w ustawieniach `hidden xl:block`. Pilnuje tego test czytający `App.css?raw`. Dwanaście scen
telefonu przeszło bez przepisywania wzorca — zmieniła się tylko scena `monitor-settings`, bo panel
ma teraz nową sekcję.

**Trwałość.** Osobny klucz `pse-dashboard-layout` (nie w `settings`, żeby uszkodzony układ nie
pociągnął progów). Reguła odczytu jak w `useSettings`: zaciskaj, nie odrzucaj — nieznany
identyfikator odpada, brakujący jest dopisywany z kanonicznej listy w kodzie jako widoczny, zła
wersja i zły JSON dają domyślne. Dzięki temu karta dodana w przyszłej wersji pojawi się sama, bez
migracji. „Przywróć układ” czyści wyłącznie ten klucz; zwinięcie kart i zapamiętana zakładka
wykresu to nawyki czytania, nie układ.

## Saldo rozpoznawane po wielkości, walidator zna dni (22.09.2026, v3.89.0)

**Skąd.** Właściciel po alarmie na jutro **uprzedza obiekty**, więc fałszywy alarm kosztuje pracę
i zaufanie klientów; najbardziej przeszkadzają mu fałszywe alarmy i brak zaufania do werdyktu.
Przypadek z 22.09, 21:01: karta AI „W czwartek i piątek operator może ogłosić przywołanie”
(24.09 −1039 MW nadwyżki przy wymaganej 2960 MW), badanie dla tych dób 1 ekstremum z 4, pasek „OK”,
odznaka 54 — cztery odpowiedzi o jednej dobie. Czwartek nie miał przy tym zdania o saldzie.

**Błąd.** `exchangePlanned` uznawał dobę za zaplanowaną przy ≥ 2 różnych wartościach salda. Od około
07.09 PSE publikuje dla D+2 wartość zastępczą, która **różni się o kilka megawatów między godzinami**
(24.09: −9/−14/−17/−18 MW), zwykle od ok. 13:45 w D−2. Odtworzenie na archiwum, doby robocze
09–24.09, ile z nich uchodziło za doby z saldem, choć saldo przychodzi dopiero ok. 13:15 w D−1:
D−2 12:00 — 0 z 11 (zastępcza jeszcze płaska), **D−2 18:00 — 11 z 11, D−1 09:00 — 12 z 12, D−1 12:00 —
12 z 12**. Zastrzeżenie o saldzie z v3.74 nie pojawiało się więc ani wieczorem, ani rano o „jutrze”
— dokładnie wtedy, gdy właściciel decyduje. Po zmianie: 0 we wszystkich czterech chwilach.

**Naprawa.** Doba ma plan, gdy największe |saldo| ≥ **700 MW** (`EXCHANGE_PLAN_MIN_PEAK_MW`): 5114
odczytów sprzed południa D−1 — najwyżej 408 MW, 1890 odczytów po 15:00 D−1 — najmniej 1033 MW.
W badaniu decyzja zapada **dla całej doby w chwili odczytu** (`plannedByReading`), bo jedna godzina
myliła się w obie strony: 7746 z 67 575 odczytów godzin 7–21 bez planu miało |saldo| > 15 MW,
a 628 z 18 561 z planem — ≤ 15 MW (prawdziwe saldo przechodzi przez zero w południe i w nocy).
`badanie.json` niesie flagę jako piąty element odczytu; strona dla starszych plików wraca do testu
godzinowego. **Werdykty minionych dób bez zmian** — przeliczone starym i nowym kodem na archiwum
z 22.09 ze zdarzeniami z rejestru: 32 z 32 doby identyczne.

**Wymagany poziom dla D+2 jest wstępny.** W każdej z 24 dób 31.08–23.09 wymagana rezerwa godzin 7–21
spadła w pierwszym odczycie po północy na początku D−1, o 376–1071 MW (mediana 813). Fakty dostają dla
dób ≥ 2 dni naprzód (kalendarz warszawski, nie data UTC) zdanie „wymagany poziom jest jeszcze
wstępny… margines jest na razie zaniżony”, bez liczb; odcisk oceny ma znacznik `P`.

**Walidator (prompt 54)** dostaje fakty dnia (`validateSummary(..., facts)`, pilnowane testem
źródłowym `summaryGateWiring`) i odrzuca: Kompas przy dniu, którego flaga nie dotyczy (22.09: „we
wtorek” o fladze na środę, godzinę po tym przedziale); „Kompas wymaga” przy stopniu 2 (1 z 12 zdań
o Kompasie w logu); „może ogłosić” o dobie bez salda, gdy tekst nie ma słowa o saldzie (134 ze 174
przyjętych tekstów z „może ogłosić” nie miało go wcale).

**Sprawdzenie.** 1317 testów, 23 sondy mutacyjne — trzy przeżyły pierwsze podejście (brak sortowania
odczytów, linia „Saldo jeszcze nie doszło”, reguła salda dla doby z planem) i dostały testy. Strażnik
wizualny bez przepisywania wzorców; w dwóch przebiegach po jednej innej scenie z różnicą na samych
liniach wykresu (`teraz-w-alercie` 0,363%, potem `kompas-light` 0,603%), równolegle chodził Playwright
agenta w drugim drzewie — drgnięcie, nie zmiana. Na żywych danych 22.09 21:56: czwartek i piątek mają
zdanie o saldzie.

**v3.89.1 — zastrzeżenie o saldzie pisze kod (23.09).** Pierwszy tekst z promptem 54 ominął regułę:
nazwa dnia w jednym zdaniu, „może ogłosić” w następnym, „wchodzi w grę” w dalszej części. Rozszerzenie
reguły na całe pole odrzucałoby — zmierzone na logu z poprawnym rozpoznaniem salda — **122 z 221**
przyjętych tekstów, czyli co drugi przebieg i nieaktualną kartę. Odrzucanie zastąpione dopiskiem:
`withSaldoCaveat` dokleja do treści „Ocena na czwartek i piątek jest wstępna: saldo wymiany na te
godziny jeszcze nie doszło.”, gdy tekst nazywa dobę z ryzykiem i bez planu salda, a sam o saldzie nie
mówi. Walidator zostaje przy dwóch regułach o Kompasie. Prompt 55. Pierwszy żywy przypadek po
v3.89.0: saldo na 24.09 doszło 23.09 o 13:15 i badanie zapisało to prawidłowo; po nim nadwyżka
824 MW, wymagana spadła nocą z 2960 do 1953 MW — **3 ekstrema z 4**, pierwszy alarm reguły od 14.09.

**v3.90.1 — model nie pisze już zastrzeżeń, które dopisuje kod (23.09).** Instrukcja z promptu 54
kazała modelowi samemu pisać o saldzie i o wstępnym wymaganym poziomie; posłuszne odpowiedzi
przekraczały 300 znaków w części dalszej (382 i 443) i były odrzucane. Prompt 56 mówi wprost, że
zastrzeżenie dopisujemy sami. Druga przyczyna odrzuceń tego wieczoru — „w wyznaczonych godzinach” —
nie pochodzi z instrukcji ani z faktów (sprawdzone), to nawyk modelu; odmowa zostaje.

**Stabilny tekst AI — pomiar zamiast założenia (23.09).** Plan zakładał ~10 tekstów na dobę zamiast
~70. Odtworzenie na historii `summary.json` (98 h, 288 tekstów): bez marginesu i z licznikami 0/1 —
56 na dobę; poziom ryzyka, Kompas, saldo i godzina najgorszego marginesu — 40; sam poziom ryzyka,
Kompas i saldo — 20. Poziomy naprawdę się ruszają przy odczytach co kwadrans, a rzadsze przepisywanie
zostawiałoby w tekście nieaktualne godziny. Nie wdrożone; do decyzji razem z makietami v3.91.

**Dalej (plan z 22.09):** v3.90.0 — ocena wstępna w interfejsie dla dób bez salda (wyciszone alerty,
poza odznaką, zastrzeżenie nad wykresem), godziny po terminie ogłoszenia na „Dziś”, stabilny tekst AI;
najpierw makiety. v3.91.0 — utrwalone werdykty badania (przed 12.10), percentyle z dni roboczych.
Równolegle eksperyment „Z branży” na telefonie. Terminy: PAT cron-job.org do 28.09, strażnik kontraktu
i archiwum przed zmianą czasu 25.10, 24.12 dniem wolnym przed 18.12.

## „Z branży” na telefonie: trzy warianty pod parametrem (23.09.2026, v3.90.0)

**Po co.** Dwanaście form wiadomości na telefonie odrzuconych na makietach; właściciel 22.09: wracamy
do eksperymentu z 17.09. To, jak wejście „nosi się” przez dzień, nie wychodzi ze zrzutu, więc trzy
warianty żyją w prawdziwej aplikacji, **włączane wyłącznie adresem**:

- `?z-branzy=pasek` — ikona w pasku obok zębatki, otwiera arkusz od dołu (bez licznika);
- `?z-branzy=dol` — stały pasek na dole, 48 px + obszar bezpieczny, „N nowe” albo „stan HH:MM”,
  otwiera arkusz; strona dostaje 48 px odstępu, żeby „Odśwież” nie chował się pod paskiem;
- `?z-branzy=gora` — trzy nagłówki pod Analizą AI, bez otwierania (najnowszy z PSE, z URE, potem
  reszta, najwyżej jeden z Paliw i gazu); jako przeczytane oznacza je ukrycie strony;
- `?z-branzy=brak` — powrót do stanu dzisiejszego.

Wybór trzyma `sessionStorage` (przetrwa wyjście do artykułu, nie przetrwa zamknięcia karty). Od
48rem hook zwraca zawsze `null` — komputer bez zmian. **Bez parametru żaden nowy komponent nie trafia
do drzewa**: strażnik wizualny 25 z 25 scen bez przepisania wzorca (jeden przebieg z `history-light`
0,58% — przesunięty przyklejony nagłówek przy scenie przewijającej, powtórka czysta).

**Arkusz w wersji uproszczonej**: `.settings-layer`/`.settings-scrim`, przejście CSS zamiast sprężyny,
przeciąganie uchwytu w dół, `#root` z `inert` i `aria-hidden`, `html { overflow: hidden }`, Gotowe /
Escape / tło, powrót fokusu. Osłona dotyku na warstwie jest konieczna — bez niej pociągnięcie listy
uruchamiało odświeżanie strony (sprawdzone przez usunięcie). Treść arkusza to te same grupy co panel
na komputerze (`NewsGroups` wyjęte z `NewsSheet`, wygląd komputera bez zmian).

**Testy**: po raz pierwszy render całej `App` w teście — `vitest.config.ts` dostał alias
`virtual:pwa-register/react` na atrapę `src/test/pwaRegister.ts` (moduł istnieje tylko w buildzie
z wtyczką PWA, a `vi.mock` nie działa przed rozwiązaniem importu). Produkcja używa prawdziwego modułu.
1370 testów; 58 sond mutacyjnych, jedna przeżyła pierwsze podejście (zwolnienie `inert` przy
odmontowaniu otwartego arkusza) i dostała test. Praca agenta w osobnym drzewie, przeniesiona na `react`
jednym commitem po v3.89.1; punkt powrotu `v3.89.1-przed-z-branzy` (tag, gałąź, archiwum — sprawdzone).

**Jak oceniać:** adres z parametrem otwarty raz w Safari na telefonie; każdy wariant przez kilka dni
w zwykłym użyciu. Po decyzji zostaje jeden (dopracowany: sprężyna, sceny strażnika), dwa pozostałe
i `useNewsExperiment` znikają. Jeśli żaden nie przekona — wszystkie trzy znikają, a telefon przestaje
pobierać `news.json`. **Nie sprawdzone:** prawdziwy iPhone (dotyk w WebKit, obszar bezpieczny,
rozmycie). Zauważone przy okazji: dwa niemal identyczne wpisy PSE (16:00 i 16:02, ten sam tytuł) —
deduplikacja generatora, nie ta zmiana.

## Niepełne archiwum w badaniu (03.10.2026, v3.90.2)

**Po co.** Od 28.09 19:00 do 03.10 18:30 UTC wygasły PAT w cron-job.org zostawił analizę na zapasowym
`schedule`: 4–5 odczytów na dobę zamiast ~96. Badanie liczyło w tym czasie werdykty z odczytów sprzed
kilku godzin (01.10: okno 3,2 h przed terminem, 02.10: 3,5 h, 03.10: 5,7 h) i pokazywało je jako zwykłą
ciszę.

**Reguła.** Werdykt `niepelne` („niepełne archiwum · poza oceną”), gdy w 24 h przed terminem najdłuższa
przerwa między odczytami przekracza 3 h (`READ_GAP_LIMIT_H`). Przerwę mierzy się na `readAt` z całego
archiwum, nie z wierszy jednej godziny — archiwum dopisuje wiersz tylko przy zmianie wartości. Próg
z pomiaru: przy działającym pulsie najdłuższa przerwa 2,0 h (kadencja godzinowa do 07.09), w czasie
awarii najkrótsza 3,1 h. Kolejność werdyktów: otwarte → test → niepełne → reszta. Doba wypada z bilansu,
zostaje w populacji percentyli (jak test). Strona: osobna zwinięta sekcja pod „Ciszą”, w rozwinięciu
wiersza długość przerwy.

**Dwie pułapki znalezione na prawdziwym archiwum.** (1) Generator wczytuje dwa miesięczne pliki, więc
01.09 wyglądało na 13 h bez odczytów — okno sięgające przed pierwszy wczytany odczyt liczy się od niego.
(2) Wyłączenie czterech dób z populacji percentyli zmieniało werdykt 11.09 (margines D−1: percentyl
0,903 → 0,889, fałszywy alarm → cisza). Odrzucone: poprawka czterech dób nie przepisuje piątej. Przy
okazji widać, jak krucha jest granica 0,9 przy ~30 dobach — 09.09 (0,906) i 11.09 (0,903) leżą na
niej; argument za utrwalaniem werdyktów w v3.91.

**Wynik na archiwum z 03.10:** zmieniają się tylko 30.09–03.10 (cisza → niepełne); pozostałe 35 dób
identyczne co do cech i werdyktów, bilans bez zmian (2 fałszywe alarmy). 1385 testów, 6 sond
mutacyjnych — wszystkie zabite. Zrzuty w WebKit na przeliczonym pliku, oba tryby. Przy okazji
„Cisza — 24 dób” → „24 doby”. Punkt powrotu `v3.90.1-przed-niepelnym-archiwum` (tag, gałąź,
archiwum — sprawdzone).

## „Z branży” na telefonie: wiersz pod analizą (12.10.2026, v3.90.3)

**Po co.** Właściciel nie sprawdził wariantów z v3.90.0: parametr w adresie żyje tylko w karcie
przeglądarki, nie w aplikacji z ekranu początkowego, a od 48rem warianty są wyłączone. Po zrzutach
i nagraniach (strona z makietami) poleciłem ikonę w pasku; odpowiedź: „nie jest intuicyjna do
kliknięcia”. Trzy podpisane wersje (napis w pasku, link w drugiej linii paska, wiersz pod analizą)
wstawione do działającej aplikacji na żywych danych, przejrzane przez agenta ze skillami apple-design
i emil-design-eng. Wybrany wiersz.

**Co.** `WierszZBranzy`: „Z branży · stan HH:MM ›” pod Analizą AI, `mx-3 mt-3`, `min-h-11`,
`rounded-xl`, wciśnięcie jak wiersz wiadomości (`news-row`). Otwiera ten sam `ArkuszTelefon`; przeczytane
przy zamknięciu. Nowe od PSE lub URE → „nowe od PSE i URE” w `text-text-secondary`; po źródle, nie po
grupie, bo Sieci niesie też Wysokie Napięcie; prasa nic nie zmienia. Nieaktualne → „stan HH:MM,
nieaktualne”. Etykieta dostępności „Z branży, …” (dwa spany czytane jako jedno słowo).
`useNewsExperiment`: bez parametru `wiersz` (DEFAULT_VARIANT), `?z-branzy=brak` zapamiętane jako
wyłączone do końca karty; pozostałe warianty nadal pod parametrem. Pasek zostaje cały dla stanu.

**Próba: tydzień, do 19.10.** Potem zostaje (i znikają `pasek`, `dol`, `gora`, hook) albo znika
wszystko, a telefon przestaje pobierać `news.json`.

**Sprawdzone.** 1393 testy, 9 sond mutacyjnych (jedna przeżyła — kolor przy danych nieaktualnych —
i dostała asercję). Strażnik wizualny: 10 scen telefonu dłuższych o 56 px, duży tekst o 81 px, nowe
wzorce; wszystkie sceny komputera bez zmian. Trzy wzorce nadpisane przez `--update` bez potrzeby
(szum wygładzania) przywrócone; `teraz-w-alercie` złapał nietypową klatkę wykresu — wzorzec z typowej,
trzy przebiegi czyste. Zrzuty w WebKit na żywych danych (393 i 375 px, oba tryby, „nowe od PSE i URE”,
`brak`, 1280 px bez wiersza). Punkt powrotu `v3.90.2-przed-wierszem-z-branzy` (tag, gałąź,
archiwum — sprawdzone).

## Zmiana czasu 25.10.2026: doba 25-godzinna (14.10.2026, v3.90.4)

**Po co.** Termin z planu z 22.09 („strażnik kontraktu i archiwum przed zmianą czasu 25.10”).
Sprawdzone na prawdziwych odpowiedziach API PSE z 26.10.2025 i 29.03.2026, nie na domysłach:
pk5l-wp daje 25 wierszy, powtórzona godzina to okres „03 - 03a” (01:00–02:00 UTC, druga 02:00),
03:00–04:00 to „03a - 04”; poze-redoze i pdgobpkd dają 100 kwadransów („02a:15” itd.), pdgsz ma
„03a:00”; czas UTC jest jednoznaczny wszędzie. Przegląd kodu przez agenta, wnioski sprawdzone.

**Naprawione.**
- **Strażnik kontraktu** (`pse.api.test.ts`) oczekiwał zawsze 72 godzin — 23, 24 i 25.10 trzy
  fałszywe alarmy (tak samo 26–28.03.2027 z 71). Teraz suma `hoursInBusinessDay` z trzech dób
  (nowa funkcja w dateHelpers, przez Intl, niezależna od strefy procesu). Odtworzone zapytanie na
  oknach z 2025/2026: stara asercja padała w 5 z 7 dni, nowa zgadza się z API we wszystkich.
- **Archiwum pk5l**: „03 - 03a” i „03a - 04” dostawały klucz godziny 3 — na danych z 26.10.2025
  dwa wiersze na każdy przebieg bez zmiany prognozy (ok. 1300 przez tydzień), dwa bloki nie do
  odróżnienia. Teraz powtórzona nocna godzina pomijana, „03a” to godzina 3 (zegarowa 03:00–04:00).
- **Karta OZE**: pasek 24 miejsc kluczowany `parseInt(hourLabel)` — „03a” nadpisywał „03”;
  w kolizji wygrywa blok, który trwa, więc podświetlony słupek pokazuje to co pierścień.
- **Walidator tekstu**: `HOUR_PATTERN` nie rozpoznawał „03a:00” — fakt z tą godziną (najgorsza
  godzina w nocy 25.10) nie dałby się zapisać w żadnej formie. Wzorzec z opcjonalnym „a”.
- **Limity** poze-redoze i pdgobpkd: 100 przy 100 kwadransach doby jesiennej; teraz 120.

**Świadomie zostawione (tylko 25.10, kosmetyka):** pasek alertów (`AlertsPanel`, oś dzielona
przez 24) przesunięty o 1/25 po godzinie 3; wykres 30 dni pomija dzisiejszy punkt „03a”; Kompas
gubi godzinę „03a:00” (`hourLabelOf` jej nie zna — noc, poziom 0); `hourTicks` pokazuje 03a na
osi; ceny z 25.10 nie trafią do archiwum cen (wymóg 24 godzin, zamierzony).

**Sprawdzone.** 1401 testów (8 nowych, na prawdziwych dobach DST), 7 sond mutacyjnych — wszystkie
zabite (w tym stan sprzed poprawki karty OZE). Strażnik wizualny bez zmian. Punkt powrotu
`v3.90.3-przed-zmiana-czasu` (tag, gałąź, archiwum — sprawdzone); rotacja: usunięty v3.89.1.

## Jakość tekstu Analizy AI: przegląd 417 tekstów i nowe reguły (22.10.2026, v3.90.5)

**Po co.** Kontrola przepuściła 12.10 nagłówek „operator może ogłosić przywołanie, a wcześniejszy próg
omija”. Agent przeczytał wszystkie zaakceptowane teksty promptu 56 z 23.09–14.10 (384, potem
korpus 417 do 15.10): 2/3 bez błędu, ale co piąty z czymś, co może wprowadzić w błąd przy decyzji
o uprzedzeniu obiektów — sprzeczność (15), odwrócona przyczyna (12), błędnie podana reguła (18),
godzina przy złym dniu lub bez dnia (29); do tego gramatyka i czas przeszły (71), zdania bez sensu
(21). Wariant A (reguły + instrukcja) wybrany przed B (zdania o ryzyku z szablonu w kodzie).

**Instrukcja, prompt 57.** Czas przeszły brał się od nas: wiersz stanów i etykiety faktów mówiły
„nadwyżka spadła poniżej 1100 MW” — teraz „jest”. Dwa nowe punkty: każda godzina z dniem, także
w nagłówku; czas teraźniejszy albo przyszły.

**Kontrola tekstu.** Nowe odmowy: czas przeszły o prognozie; „W środa / sobota / niedziela”,
„dzisiejszej dnie”; zakres od tej samej godziny do tej samej; „bez możliwości pominięcia”,
„bez pomijania”, „bezwarunkowo”; „swoboda” bez nadwyżki w zdaniu; nadwyżka nad progiem jako powód
przywołania (bez „nie musi”/„wybór”); „w żadnym dniu” obok „może ogłosić”; godzina w nagłówku bez
dnia; „za późno” przy dniu, którego zakresy są jeszcze do ogłoszenia (z faktów, `ranges` w
`days`). Poszerzone: mgliste pory („we wskazanych”, „w wybranych godzinach”, „w wyznaczonych
porach”, „do godzin porannych”). Naprawione: reguła „jeden zakres na kilka dni” nie widziała
„środę/sobotę/niedzielę” (`\w` to ASCII) — po naprawie zakres poprzedzony innym nazwanym dniem
i zdania z „odpowiednio” przechodzą (dwa poprawne teksty, które pierwsza wersja odrzucała).

**Pomiar.** Odtworzenie korpusu z faktami „przepuszczającymi” (wszystkie godziny i daty z tekstu):
obecna kontrola 0/417, nowa 120/417 — czas przeszły 59, godzina w nagłówku bez dnia 22 (około
połowa to teksty o dziś bez słowa „Dziś”, połowa wskazuje zły dzień), mgliste 20, inne 19; każdy
przeczytany. Odrzucony kandydat: „w całym okresie” obok „może ogłosić” (7 z 9 trafień poprawnych).
Reguły „za późno” nie da się zmierzyć na korpusie (log nie trzyma faktów) — tylko testy.

**Ryzyko do obserwacji.** Więcej odmów na start, dopóki model nie przyjmie promptu 57. Przy pulsie
co 15 minut odmowa kosztuje kwadrans; karta chowa tekst po 12 h. Sprawdzić dziennik prób po dobie.

**Sprawdzone.** 1416 testów (15 nowych, przykłady dosłownie z logu), 16 sond mutacyjnych — jedna
przeżyła (przykład „odpowiednio” był za długi, by reguła go w ogóle dotknęła) i dostała zdanie
z logu. Punkt powrotu `v3.90.4-przed-jakoscia-tekstu` (tag, gałąź, archiwum — sprawdzone);
rotacja: usunięty v3.90.1.

## „Z branży” zostaje: wiersz na stałe, eksperyment usunięty (22.10.2026, v3.90.5)

Decyzja właściciela po tygodniu próby wiersza (12–19.10): **zostaje**. Zgodnie z planem z v3.90.0
usunięte: `PasekIkona`, `PasekDolny`, `SekcjaGora`, hook `useNewsExperiment` z parametrem
`?z-branzy=` i `sessionStorage`, miejsce `newsButton` w `Header`, style `.zb-bar`, wariant `'telefon'`
w `pickCardRows` (był tylko dla sekcji „góra”) i `countNew`/`newLabel`. Folder
`news/eksperyment` → `news/telefon`. Wiersz renderuje się na telefonie (poniżej 48rem) bez
żadnego parametru; stary adres z `?z-branzy=` niczego już nie zmienia. Arkusz zostaje w wersji
z próby (przejście CSS zamiast sprężyny) — dopracowanie do zrobienia, jeśli będzie potrzeba.
Strażnik wizualny bez zmian (wiersz był już w scenach telefonu); 1384 testy (usunięte testy trzech
wariantów i hooka), sondy na warunek telefonu i granicę 48rem — zabite.

## Doby bez salda: ocena wstępna i przygotowanie szacunku salda (28.10.2026, v3.90.6)

**Po co.** Właściciel: „brak salda zakłamuje następne dni — przewidujmy wymianę, zaznaczajmy, a gdy
przyjdzie docelowa, pokazujmy ją nadrzędnie”. Rozpoznanie (workflow 6 agentów, tylko odczyt,
zweryfikowane przez sceptyka) dało cztery rzeczy:
- Bez planu salda margines 17–21 jest zaniżony o 1,0–1,4 GW (mediany, 22 doby robocze), a 10–14
  zawyżony, bo Polska wtedy eksportuje. W 6 z 22 dób wszystkie ujemne godziny znikały po planie.
- Plan na dobę D: PSE publikuje go w D−1 o 13:02–13:22 (29 z 31 dób), odczyt do 13:45. Jutro do tej
  pory też jest bez salda (32 z 32 migawek o 9:00 i 12:00).
- Szacunek salda E5 (½ ta sama godzina ostatniej doby z planem + ½ średnia tego typu doby z 4 tyg.)
  daje MAE 1,06 GW zamiast 1,47 (2026, h=1) przy paśmie P10–P90 ok. 3 GW. Względem stanu
  w terminie ogłoszenia zamienia fałszywe alarmy na przeoczenia (12/2/3 wobec 14/4/1 dób), więc
  szacunek nie wchodzi do alarmów.
- Decyzja z 22.09 („doby bez salda oceniać wstępnie”) nie była wdrożona: odznaka liczyła wszystko.
  30.10 widziane 28.10 miało 20 godzin na czerwono.

**Decyzje właściciela (28.10).** Szacunek tylko jako opis, najpierw 2–3 tygodnie w tle z pomiarem
(etap 2, osobno). Ocenę wstępną wdrożyć teraz, jutro przed 13:15 też wstępne. Do tego archiwum
PV, wiatru i zapotrzebowania, dymek generacji, saldo jutra z `pwm-rdn` (etap 2) i Wigilia.
Makiety (artefakt, agent ze skillami apple-design i emil-design-eng) przyjęte bez zmian.

**Wdrożone.**
- `datesAwaitingExchangePlan` (exchangePlan.ts): odznaka liczy tylko doby z planem.
- Zakładka dnia: pusty pierścień przy dacie (`Segment.provisional`), dla czytnika „, ocena wstępna”.
- Karta alertów doby wstępnej: te same okna i MW, szare wiersze z cienką kolorową kreską, bez
  trójkąta, szara plakietka „wstępnie”, oś kreskowana (`.alert-bar-provisional`), zdanie
  `provisionalCaveat` nad listą („w czw. 29.10 około 13:00–13:45”, „dziś”, „jeszcze nie doszedł”).
- `EXCHANGE_ARRIVAL_OBSERVED_LOCAL` 13:00–13:45; to samo zdanie na podstronie badania.
- Dymek wykresu generacji: „Wymiana: jeszcze bez planu”, w tabeli „—”.
- Wigilia dniem wolnym od 2025.
- `data/pk5l-oze-archiwum`: PV, wiatr, zapotrzebowanie z chwili odczytu (merge=union), do
  uczciwego pomiaru korekty szacunku.
- Strażnik wizualny: sceny `doba-wstepna-light/-dark` (saldo −12 od 06.08 w fiksturze).

**Sprawdzone.** 1408 testów, 11 sond mutacyjnych (wszystkie zabite), strażnik: dotychczasowe sceny
bez zmian, nowe wzorce przejrzane. Zrzuty WebKit na żywych danych (393 i 375 px, oba tryby).
Punkt powrotu `v3.90.5-przed-ocena-wstepna`.

**Zauważone przy okazji:** strażnik po przełączeniu dnia robi zrzut przed narysowaniem linii wykresu
rezerwy (`tomorrow-light` ma same punkty) — sceny z `dayIndex` nie pilnują wyglądu wykresu.

## Saldo szacowane w tle: etap 2 (28.10.2026, v3.90.7)

**Po co.** Etap 2 decyzji z 28.10: szacunek salda liczony co przebieg, zapisywany i mierzony przez
2–3 tygodnie, bez niczego na ekranie. Liczby idą do właściciela przed etapem 3 (szacunek jako opis
pod flagą `?saldo=1`, makiety przed kodem).

**Wdrożone.**
- `saldoSzacunek.ts`:
  - E5 dla h=1–2: ½ × ta sama godzina ostatniej doby z planem + ½ × średnia tej godziny z dób tego
    samego typu z 28 dni do niej włącznie. Dla h≥3 sam profil.
  - Typy dób: robocza / sobota / niedziela-święto (Wigilia też). Co najmniej 3 doby danego typu,
    tylko doby z planem (`exchangePlanned`), wynik zaokrąglony do 100 MW.
  - Pasmo P10/P90 dla każdej godziny i dla h=1, 2, ≥3 jako stałe, policzone z planów końcowych PSE
    z 01.01–28.10.2026 (300 dób). W tej próbie pasmo objęło 80,3%, a MAE dla h=1 w godzinach 7–21
    wyniosło 1068 MW, tak jak w rozpoznaniu.
- Historia: `planned_exchange` dopisane do `HISTORY_FIELDS_WITH_MIX`. Te 30 dni generator i tak
  pobiera, więc nie ma nowych zapytań do pk5l-wp. Na telefonach bez zmian.
- Jutro z `pwm-rdn`:
  - pobierane od 12:00 czasu polskiego, dopóki jutro opiera się na dzisiejszym planie (ok. 5 zapytań
    na dobę);
  - suma wszystkich granic, średnia z czterech kwadransów godziny;
  - null na granicy synchronicznej, LT lub SE oznacza brak wyniku (D+2 ma wypełnione tylko UA);
  - sprawdzone na żywo 28.10 dla 29.10: znak się zgadza, w nocy różnica 8–45 MW, w dzień do 300 MW
    od planu, który PSE zdążyło już poprawić;
  - godzina to czas polski początku kwadransu, liczony z `dtime_utc`. Lokalny koniec kwadransu wiosną
    dawał nieistniejącą godzinę 2, bo kwadrans 01:45–02:00 kończy się o „03:00:00”. Kwadranse z „a”
    w `dtime` (powtórzona godzina jesienią) są pominięte, jak w archiwum. Prawdziwe doby 29.03
    i 25.10.2026 są w fiksturach.
- Log `data/saldo-szacunki/YYYY-MM.jsonl` (`merge=union`): wiersz
  `[doba, godz, h, metoda, mw, p10, p90, readAt]` przy każdej zmianie. Obejmuje te same doby, które
  aplikacja oznacza „wstępnie” (`datesAwaitingExchangePlan`).
- `saldoOcena.ts` → `data/saldo-ocena.json`, zapis tylko przy zmianie. Dla każdej doby po dojściu
  planu liczy:
  - błąd salda w godzinach 7–21 względem pierwszego planu i względem stanu w terminie
    (godzina − 8 h), osobno dla każdej metody i horyzontu oraz dla wartości zastępczej;
  - pokrycie pasma;
  - werdykty dób roboczych (trafiona / fałszywa / przeoczona / spokojna), widziane tuż przed planem,
    dla rezerwy PSE i dla rezerwy z szacunkiem przy k=0,5 i k=0,9.
  Werdyktu nie dostaje doba, w której plan zobaczono ponad 60 min po poprzednim przebiegu generatora
  (awaria pulsu 29.09–14.10 dawała przerwy 6–13 h). Liczy się rytm generatora, nie wiersze samej doby:
  archiwum zapisuje wiersz tylko przy zmianie, a w spokojną niedzielę doba poniedziałkowa stoi
  godzinę bez zmian. Godziny, których termin minął przed dojściem planu, nie mają błędu „w terminie”.
  Doba zamknięta (wszystkie terminy minęły) jest ostateczna i przechodzi do kolejnych plików bez
  przeliczania. Przy każdym wyniku zapisane są sumy, więc wyniki zbiorcze składają się dokładnie.
  Bez tego od 1. dnia miesiąca doby sprzed dwóch miesięcy wypadałyby z oceny, bo generator czyta
  dwie partycje. Na prawdziwym archiwum byłoby to 48 → 26 dób, z przenoszeniem zostaje 48 i te same
  wyniki zbiorcze. Pole `stage3` zbiera próg: co najmniej 15 dób roboczych, pokrycie E5 dla h=1 co
  najmniej 75%, przeoczeń nie więcej niż przy samej rezerwie PSE.
- **Zmiana wobec planu:** w etapie 2 nie ma `public/saldo.json`. Żaden telefon go jeszcze nie czyta,
  a plik w `public/` przebudowywałby stronę przy każdej zmianie. Wejdzie w etapie 3 razem z bramką.
- Archiwum pk5l jest czytane raz na przebieg (`readArchiveRows`), wspólnie dla badania i oceny.

**Przegląd przed wdrożeniem** (workflow: 4 recenzentów, każdy zgłoszenie sprawdził sceptyk). Zgłoszeń
było 9, potwierdzone 4, wszystkie o niskiej wadze i poprawione: wypadanie dób na przełomie miesiąca,
godzina 2 w pwm-rdn wiosną, próg 60 min liczony od wierszy doby, błąd „w terminie” przy planie po
terminie. Odrzucone: brak limitu czasu dla pwm-rdn (Node przerywa po ok. 5 min, wtedy zostaje E5)
i luki w strażniku izolacji. Te ostatnie i tak domknięte: import dynamiczny, ścieżka z „.ts”, nazwa
pliku danych, test faktów AI, który nie może przejść na pusto.

**Sprawdzone.**
- 1449 testów. Sondy mutacyjne: 20 na pierwszej wersji i 12 na poprawkach z przeglądu. Za pierwszym
  razem przeżyło 3 i 4, po poprawkach (martwy warunek „a” usunięty, testy dopisane) wszystkie są
  łapane. Sondy kontrolne, które nie zmieniają zachowania, przeżyły, jak powinny.
- Strażnik `saldoShadowWiring` pilnuje trzech rzeczy: żaden moduł aplikacji nie importuje szacunku,
  generator nie pisze do `public/`, fakty AI nie zawierają szacunku. Sondy w App.tsx (import
  statyczny, import dynamiczny z „.ts”, pobranie `saldo-ocena.json`) zostały złapane.
- Symulacja na prawdziwym archiwum (09.09–27.10, szacunek sprzed planu liczony z planów końcowych
  PSE), 22 doby robocze z odczytem na czas, w układzie trafione / fałszywe / przeoczone:
  - sama rezerwa PSE: 15/4/1;
  - k=0,5: 15/3/1;
  - k=0,9: 13/2/3.
  To odtwarza rozpoznanie (14/4/1, 14/3/1 i 12/2/3 na 21 dobach). MAE względem pierwszego planu:
  E5 dla h=1 1094 MW, wartość zastępcza 1198 MW. Pokrycie pasma 81,7%.
- Pierwszy plan z 13:15 jest co do wielkości średnio o ok. 300 MW mniejszy niż wersja końcowa
  (1212 wobec 1506 MW, różnica bezwzględna 357 MW). Dlatego ocena mierzy względem pierwszego planu
  i stanu w terminie, a nie wersji końcowej.
- Generator na kopii repozytorium (żywe PSE, bez kluczy): 5 dób bez planu (od 30.10 E5 h=1 do 03.11
  profil h=5), 120 wierszy. Drugi przebieg dopisał 0 wierszy, ocena się nie zmieniła. Cały przebieg
  trwa 5 s.
- Punkt powrotu `v3.90.6-przed-szacunkiem-salda`.

**Do sprawdzenia po dobie:** pierwsza doba z dojściem planu w `data/saldo-ocena.json` (30.10, plan
29.10 ok. 13:15); czy wynik `pwm-rdn` dla 30.10 wszedł do logu 29.10 po 13:04; przyrost logu na dobę.
**Ocena:** 15 dób roboczych od 30.10 (11.11 wolne) przypada na 20.11.

## Maile z GitHuba: awarie Pages i fałszywy alarm strażnika (04.11.2026, v3.90.8)

**Co przyszło.** Od wdrożenia v3.90.7 (28.10) padło 5 przebiegów, wszystkie 3–4.11:
- 4 razy „Podsumowanie AI”, zawsze krok `actions/deploy-pages` w zadaniu `deploy`, a zadanie `summary`
  zielone, czyli dane zapisane. Przyczyny po stronie GitHuba:
  - 03.11 12:31 UTC: brak artefaktu (status GitHuba nie wymienia wtedy awarii);
  - 04.11 10:01 UTC: 502, 11:16 UTC: 500 (obie w czasie awarii 09:49–11:50);
  - 04.11 18:31 UTC: limit czasu, 15 min po końcu awarii Actions (17:40–18:16).
- 1 raz strażnik „Zapisy podsumowania” (04.11 16:24 UTC) z tekstem „każdy to bezpowrotnie utracony
  odczyt”. To był **fałszywy alarm**: liczył przebiegi ze statusem failure, a oba odczyty leżały już
  w repozytorium. Odczytów nie stracono. Strona wróciła sama przy kolejnej publikacji.

**Poprawione.**
- `zapisy-podsumowania.yml`: liczy tylko przebiegi z padniętym zadaniem `summary`, publikacje podaje
  osobno w logu. Alarm o słabym pulsie bez zmian.
- `summary.yml`, zadanie `deploy`: dwa podejścia do `deploy-pages` (drugie po 2 min, limit 5 min),
  potem ostrzeżenie zamiast czerwonego przebiegu. Nikt nie może nic zrobić z awarią Pages, a kolejna
  publikacja (ok. 75 na dobę) buduje najnowszy stan. Padnięcie builda nadal jest głośne.
- **Cena:** trwałą awarię publikacji zgłosi dopiero strażnik świeżości, po 15 h, plus opóźnienie jego
  crona (strażniki startują nawet 8 h po terminie). Telefon pobiera dane PSE sam, więc w tym czasie
  starzeją się tylko analiza AI, ceny i wiadomości. `deploy.yml` (wdrożenia kodu) zostaje głośny.

**Sprawdzone.** Skrypt strażnika uruchomiony lokalnie ze stubem `gh`, stara i nowa wersja: prawdziwe
zadania z 04.11 dają w starej alarm, w nowej zielony wynik. Dwa utracone zapisy, słaby puls i błąd
API nadal dają czerwony wynik. `workflowGuardWiring.test.ts`, 6 sond mutacyjnych złapanych, składnia
YAML sprawdzona PyYAML. **Nie sprawdzone:** ścieżka ponowienia na GitHubie, bo uruchamia ją dopiero
prawdziwa awaria. Przy następnej trzeba zajrzeć w adnotacje przebiegu.

**Etap 2 po tygodniu (log od 28.10).**
- 7 dób ocenionych, 4 robocze z werdyktem (wszystkie „trafione” przy każdym k), pokrycie E5 h=1 84,8%.
- MAE względem pierwszego planu: E5 h=1 884 MW, wartość zastępcza 1059 MW. Próba jest jeszcze mała.
- **`pwm-rdn` nie dał ani jednego wiersza.** Wynik rynku wychodzi o 13:02, przebiegi są o 13:00 i 13:15,
  a o 13:15 plan jest już w pk5l-wp (7 z 7 dób). Przy tym rytmie ta ścieżka nic nie wnosi, a kosztuje
  ok. 5 pustych zapytań na dobę. Do decyzji przy etapie 3: usunąć albo dodać przebieg o 13:05.

**Zauważone przy okazji:** ostrzeżenie „Node.js 20 is deprecated” dla `configure-pages`
i `upload-artifact` (działają wymuszone na Node 24, maili nie generuje).

## Odstawienia i ubytki MWE: pomiar w tle i strażnik kalendarza (15.12.2026, v3.91.0)

**Po co.** Właściciel: zbadać „planowane ograniczenia dyspozycyjności i odstawienia MWE” i pokazać
je „dla oka”, nawet jeśli rezerwa już je uwzględnia. Rozpoznanie na żywym API i archiwum:
- To pole pk5l-wp `planned_restr_mwe_avail_shutdown` (godzinowe MW; 16.12 18:00 = 7180 MW).
  Obok `sum_unav_oper_cond` (niedostępność z warunków eksploatacyjnych, WE; już pobierane jako
  `outages`) i `fcst_unav_energy` (ograniczenia sieciowe). Nazwy kolumn z kodu strony raporty.pse.pl.
- Rezerwa PSE już je zawiera: `surplus = moc dyspozycyjna JW dla OSP + generacja nieświadcząca RB +
  saldo − zapotrzebowanie` (±1 MW na 1000 godzin). Komentarz PSE: „Zdolności wytwórcze uwzględniają
  wyłącznie planowane, zgłoszone przez wytwórców, ubytki mocy wynikające z przyczyn elektrownianych”.
- **Dalsze dni wyglądają za dobrze.** Moc dostępna doby D (przybliżenie z archiwum pk5l i OZE:
  rezerwa − saldo + zapotrzebowanie − PV − wiatr; 25 dób roboczych 09.11–14.12, godz. 7–21) widziana
  k dni wcześniej jest wyższa niż w D−1 18:00 o: +0,9 GW (k=2), +1,6 (3), +2,0 (4), +2,6 (5),
  +3,2 (6). W oknie 15.12 odstawienia na 18:00 spadają 7,2 → 4,4 GW (D+7) → 2,2 GW (od 01.01),
  ubytki WE 3,0 → 1,5 → 0,06 GW.
- „Planowane Remonty” (`unav-pk5l`): postoje JWCD z typem (RA awaryjny, RS średni, RK kapitalny,
  RB bieżący, OS oswajanie inwestycji, WE warunki eksploatacyjne, Q ciepłownictwo), bez MW.
  16.12 18:00: 37 zgłoszeń. Zgłoszenia, nie jednostki: bez kodów nie da się wykryć dubli.
- `cap_market_obligation` > 0 dokładnie w dni robocze 07–21: 0 różnic z kalendarzem aplikacji na
  754 dobach (01.01.2025–24.01.2027), Wigilia i święta ruchome włącznie.

**Decyzje właściciela (15.12).** Najpierw pomiar w tle; przyczyna widoczna „dla oka”; uwaga
o dalszych dniach po liczbach; lista remontów tylko jako liczby i typy, bez nazw elektrowni i kodów
jednostek nigdzie; strażnik kalendarza z mailem tylko przy różnicy.

**Wdrożone (etap 1, nic na ekranie).**
- `hourlyArchive.ts`: fabryka małego archiwum godzinowego (lista pól, wiersz przy zmianie, opcjonalny
  filtr bloków). `ozeArchive.ts` na niej, format wierszy OZE bez zmian (testy bez zmian).
- `ubytkiArchive.ts` → `data/pk5l-ubytki-archiwum/` (`merge=union`): `[doba, godz, odstawienia,
  WE, ograniczenia sieciowe, moc dyspozycyjna dla OSP, readAt]`, tylko dni robocze 07–21. Moc dla OSP
  domyka wzór rezerwy, więc pomiar rozdzieli przesunięcie na składowe. Między dwiema publikacjami
  (19 min) zmieniła się w 78 z 360 godzin, odstawienia w 34, WE w 32, sieciowe w 0.
- `OUTAGE_ARCHIVE_FIELDS` w `api.ts`, pobierane tylko przez generator; telefony bez zmian.
- Strażnik kalendarza w `pse.api.test.ts` (`api-contract.yml`, codziennie): dla 14 dni naprzód
  `cap_market_obligation > 0` ⇔ `isWorkingDay` i godziny 07–21; przy różnicy lista dób w treści
  błędu. 14 dni, bo dalej PSE może jeszcze nie mieć obowiązków na nowy rok dostaw.

**Sprawdzone.** 1467 testów, `npm run test:api` na żywym API (4 przypadki), 19 sond mutacyjnych
złapanych (m.in. bez Wigilii → „2026-12-24: okno tylko w aplikacji”, okno od 08:00, bez filtra okna,
bez deduplikacji). Generator na kopii: 75 wierszy (5 dób × 15 godzin, ok. 70 B), drugi przebieg 0.
Archiwum obejmuje dni pobierane przez generator (5 dni roboczych), jak archiwum pk5l.

**Dalej.** Po 48 h przyrost archiwum (szacunek ok. 4–8 MB/mies.). Etap 2: makiety „dla oka”
(karta odstawień i ubytków dzień po dniu, liczby zgłoszeń JWCD wg typu, wiersz w dymku), potem kod.
Etap 3 po ok. 15 dobach roboczych pomiaru (święta po drodze — ok. połowa stycznia).

## Odstawienia i ubytki mocy na ekranie: karta „dla oka” (15.12.2026, v3.92.0)

**Po co.** Właściciel chce widzieć planowane odstawienia MWE i ubytki eksploatacyjne „dla oka”,
choć rezerwa PSE już je zawiera. Makiety (strona z czterema wariantami na żywych danych, przegląd
wyglądu przez recenzenta ze skillami apple-design i emil-design-eng): recenzent stawiał A1 (dzień
po dniu), właściciel wybrał **B, godzina po godzinie** — po poprawkach ze stałą skalą, więc różnica
między dniami widać po przełączeniu zakładki.

**Wdrożone.**
- `planned_restr_mwe_avail_shutdown` w `FORECAST_FIELDS` → `PSEDataPoint.plannedOutages`
  (stara pamięć podręczna: `null`). Z `OUTAGE_ARCHIVE_FIELDS` usunięte (byłoby podwójnie).
- `fetchUnitOutages` (unav-pk5l, „Planowane Remonty”): `$select=reason,start_dtime_utc,end_dtime_utc`,
  `state eq 'AK'`, okres nachodzący na widoczne okno. Nazwy elektrowni i kody jednostek nie są
  pobierane; `parseUnitOutages` i tak zostawia tylko typ i okres.
- `odstawienia.ts`: najciaśniejsza godzina (najniższy margines w oknie 07–21, w weekend z całej doby),
  zgłoszenia aktywne w bloku (styk krawędzi się nie liczy), opis „remonty kapitalne 7, średnie 2,
  bieżące 3, awaryjne 2; warunki eksploatacyjne 24” (awaryjne bez wyróżnienia), 24 sloty godzin,
  stała skala 12 GW, zdanie o dalszych dobach od D+3 (tymczasowo, do pomiaru z etapu 1).
- `OutagesCard.tsx` pod kartą alertów, za zakładką dnia: dwa neutralne szarości (tokeny
  `--series-outage-*`, w ciemnym odwrócone), kropka pod osią przy godzinie z nagłówka, dotyk słupka
  jak w karcie OZE, zdania stałe („już uwzględnione w rezerwie… i w alertach”, „liczba zgłoszeń nie
  jest liczbą jednostek”). Listę postojów pobiera sama karta (`useUnitOutages`), nie App.
- `useHourScrub.ts`: obsługa dotyku paska godzin wyjęta z `RenewableMixCard` bez zmian zachowania
  (19 testów karty OZE przechodzi bez zmian), używana przez obie karty.
- Dymek wykresu generacji: „Odstawienia planowe”, „Ubytki mocy” → „Ubytki eksploatacyjne”.
- Tekst Analizy AI bez zmian — wzmianka o remontach czeka na osobną decyzję.

**Pilnowanie.** `outagesWiring.test.ts`: alerty, ich zakresy, pasek statusu, okresy przywołania
i najgorsze ryzyko identyczne przy dowolnych odstawieniach; żaden moduł ryzyka, badania ani tekstu
AI nie czyta odstawień ani listy postojów; hook listy importuje tylko karta; żaden moduł nie zawiera
nazw pól z nazwami elektrowni i kodami jednostek.

**Strażnik wizualny naprawiony.** Zrzut całej strony rozciąga okno do wysokości strony, a wykresy
przeliczają się przy tej zmianie rozmiaru, ścigając się ze zrzutem. Na czystym kodzie wypadało to
stale bez linii (dawna uwaga o scenach bez linii wykresu), a karta przesunęła moment na granicę i
sceny zaczęły skakać co drugi przebieg. Teraz strażnik najpierw rozciąga okno, czeka 400 ms, potem
robi zrzut: wykres rezerwy z liniami i pasmami, trzy przebiegi z rzędu bez różnic. Wzorce odnowione
(25), nowe sceny `odstawienia-dalsze-light/-dark` (D+3, zdanie o niepełnym planie), fikstura
`pse-unav.json` i trasa `unav-pk5l` w `scripts/visual.mjs`.

**Sprawdzone.** 1494 testy, sondy mutacyjne (12 + 2 dopisane po przeżyciu: mapowanie pola, stara
pamięć), zrzuty WebKit karty z prawdziwego kodu na żywych danych (393/375, oba tryby) na stronie
z makietami. Punkt powrotu `v3.90.8-przed-odstawieniami`.

## Karta odstawień rozwijana, odstawienia w tekście AI, drugie podejście przy wdrożeniu (15.12.2026, v3.93.0)

**Po co.** Właściciel po v3.92.0: „aż chce się kliknąć, by rozwinąć, a jak kliknę, pokazuje godzinę” —
dotyk przestawiał tylko znacznik godziny. Makiety: zwinięta karta + rozwinięcie A (zgłoszenia wg typu
z terminami końca) albo B (tabela godzin 07–22, w ciągu doby prawie te same liczby). Właściciel:
„rekomendacje rób” — A, drugie podejście przy wdrożeniu kodu i odstawienia w tekście AI.

**Wdrożone.**
- `OutagesCard`: górna część to jeden przycisk rozwijania jak w „Analizie i trendach” (strzałka,
  `.collapsible`, `usePersistentFlag('outages-expanded')`, domyślnie zwinięta). Wybieranie godziny
  palcem usunięte; liczby zawsze dla najciaśniejszej godziny. Zwinięta: „Zgłoszenia postojów JWCD
  o 15:00: 38”. Rozwinięta: `outageGroups` (odstawienia.ts) — typ, liczba, „do 17.12, 23.12 (2), 31.12
  i później (3)” (koniec o północy czasu polskiego liczy się dla dnia poprzedniego; „i później” liczy
  zgłoszenia), remonty awaryjne z pełnym okresem od–do. Nadal bez nazw i kodów.
- `useHourScrub` zostaje w karcie OZE (jedyny użytkownik).
- Tekst AI: czynnik „odstawienia” w `generationNorm.ts` (norma z 30 dni; `planned_restr_mwe_avail_shutdown`
  w `HISTORY_FIELDS_WITH_MIX`, tylko generator). Tylko jako przyczyna: `CAUSE_ONLY` — mniej odstawień
  niż zwykle nie jest czytane jako pomoc ani nie psuje „nic nie odstaje od normy”, bo dalsze dni mają
  ich mniej przez niepełny plan PSE. Na żywych danych 15.12: norma ok. 9 GW (P10 7,3, P90 10,2),
  dziś i jutro w normie — tekst o nich milczy. Moduły ryzyka nadal ich nie czytają (outagesWiring).
- `deploy.yml`: drugie podejście do `deploy-pages` po 2 min; jeśli i ono padnie, przebieg jest
  czerwony (mail) — wdrożenie kodu ma być głośne. Powód: v3.92.0 przeszło wszystkie kroki i padło
  na „No artifacts named github-pages” (GitHub); stronę i tak wystawił generator 9:31.
- Strażnik wizualny: sceny `odstawienia-rozwiniete-light/-dark`; wzorce odnowione (karta niższa o 38 px).

**Sprawdzone.** 1504 testy, 10 sond mutacyjnych złapanych (termin o północy, liczba dni, okres
awaryjnych, kolejność, pamięć stanu, zawsze rozwinięta, odstawienia jako pociecha, kierunek czynnika,
historia bez pola, ciche drugie podejście), strażnik wizualny stabilny (2 przebiegi), zrzuty WebKit
na żywych danych na stronie z makietami.

## Karta odstawień na komputerze w prawej kolumnie (15.12.2026, v3.93.1)

**Po co.** Właściciel: „ubytki w dobrym miejscu? nie za nisko? na kompie po prawej sporo miejsca
niewykorzystanego”. Na komputerze karta stała na dole kolumny z wykresem, pod alertami, a prawa
kolumna kończyła się w połowie ekranu.

**Zmiana.** Karta przeniesiona na początek komórki `readings` (App.tsx) z `data-card="outages"`;
w `layout.ts` nowa karta „Odstawienia i ubytki” w grupie `readings`, pierwsza — z przełącznikiem
w Ustawienia → Układ (komputer). Na telefonie kolejność bez zmian (komórka `chart` kończy się
alertami, `readings` idzie zaraz po nich): wszystkie sceny telefonu w strażniku bez różnic.
Monitor: karta na górze prawej kolumny, strona krótsza o ok. 260 px; laptop: druga kolumna pod
„Z branży”, nad OZE. Scena `uklad-ukryte-monitor` ukrywa teraz też tę kartę (bez niej prawa
kolumna by została). 1504 testy; testy układu uzupełnione o przypadek, w którym sama karta
odstawień trzyma kolumnę.

## Karta odstawień: dotknięcie godziny i rozwijanie pod strzałką (15.12.2026, v3.93.2)

**Po co.** Właściciel: „fajnie by było na daną godzinę kliknąć i zobaczyć dokładnie dane,
aktualnie pod kliknięciem jest zwiń/rozwiń zamiast zostawić to pod strzałką”. W v3.93.0 cała górna
część karty była jednym przyciskiem rozwijania i zabrała wybór godziny.

**Zmiana.** Rozwija i zwija tylko strzałka (osobny przycisk 44 pt, `aria-expanded`). Pasek wraca
do `useHourScrub` (jak w karcie OZE): dotknięcie zatrzymuje godzinę, ponowne dotknięcie tego samego
słupka albo dotknięcie poza paskiem wraca do godziny o najniższym marginesie, mysz pokazuje godzinę
pod kursorem. Za wybraną godziną idą: zakres w nagłówku („· najniższy margines” tylko przy tej
godzinie), suma w GW, legenda z dokładnymi MW (dwa wiersze: opis po lewej, MW po prawej), wiersz
zgłoszeń i rozwinięta lista. Wybrany słupek dostaje obwódkę; pozostałych nie przyciemniamy, bo
przyciemniony ciemnoszary odcień odstawień wyglądał jak jasnoszary kolor ubytków. Suma w GW
przeszła do wiersza z godziną, przez co tytuł na telefonie nie ucina już nazwy dnia (ucinał ją
już wcześniej przy 393 px). Karta jest wyższa o ok. 25 px; 24 wzorce strażnika przebudowane,
reszta bez różnic. Testy karty: strzałka jako jedyny przełącznik, pasek poza przełącznikiem,
odczyt godziny palcem (MW, nagłówek, zgłoszenia, obwódka, powrót); 11 sond mutacyjnych zabitych
(jedna przeżyła na danych z równymi ubytkami w całej dobie, więc dane testowe różnicują noc).

## Kliknięcie myszą zatrzymuje godzinę (15.12.2026, v3.93.3)

**Po co.** Właściciel po v3.93.2: „jak klikam, to wraca na godzinę aktualną, dziwne to jest”.
`useHourScrub` zatrzymywał godzinę tylko po dotknięciu palcem; mysz pokazywała godzinę pod kursorem,
a puszczenie przycisku wracało do godziny spoczynkowej (w OZE bieżącej, w odstawieniach tej
o najniższym marginesie), więc kliknięcie wyglądało, jakby się cofało. Takie było założenie sprzed
wersji dotykowej („mysz zawsze może wrócić kursorem”), zapisane nawet w teście.

**Zmiana.** Puszczenie przycisku zatrzymuje godzinę niezależnie od rodzaju wskaźnika — w obu
paskach (OZE i odstawienia), bo hak jest wspólny. Najechanie kursorem na inną godzinę tylko ją
podgląda; zjazd z paska pokazuje z powrotem zatrzymaną, nie spoczynkową. Ponowne kliknięcie tego
samego słupka albo kliknięcie poza paskiem zwalnia. Telefon bez zmian. Sprawdzone myszą na żywych
danych w WebKit i Chromium (oba paski); test „mysz wraca do bieżącej godziny” zastąpiony testem
zatrzymania, podglądu i zwolnienia; 4 sondy mutacyjne zabite; strażnik wizualny bez różnic
(karta w spoczynku wygląda tak samo). 1506 testów.

## Tekst AI: godziny po terminie ogłoszenia (23.12.2026, v3.93.4)

**Po co.** 23.12 od 6:01 karta pisała w nagłówku „dziś między 13:00 a 14:00 operator może ogłosić
przywołanie, ale nie musi”, a pod spodem „na ogłoszenie jest już za późno”. Właściciel: „popraw też
ten tekst AI”. Przegląd 4122 opublikowanych tekstów (22.10–23.12, 62 dni):

| Usterka | Tekstów | Przyczyna |
|---|---|---|
| nagłówek „może ogłosić” o dobie po terminie | 292, w 44 dniach | fakty podawały „operator może ogłosić” bez względu na osiem godzin |
| nagłówek bez słowa o niedoborze | 524 | 467 z nich: wskazówka „zacznij od tego, czy sytuacja jest typowa”, losowana co piątą godzinę UTC |
| zakres częściowo po terminie podany w całości | 247 | zakres liczył się jako otwarty, gdy otwarta była choć jedna godzina |
| tekst urwany w pół słowa | 129 | nieznana; odpowiedź modelu kończy się za wcześnie |
| „jutro” o dobie, która już trwa | 94 z 194 pisanych tuż po północy | runner chodzi w UTC |

**Zmiana.** `callPeriodRanges` dzieli zakres tam, gdzie mija osiem godzin. Godziny po terminie mają
w faktach własny stan („NA OGŁOSZENIE PRZYWOŁANIA JEST JUŻ ZA PÓŹNO, choć rezerwa nie pokrywa
wymaganego poziomu”), bez „może”, „nie musi” i „ma wybór”; nie obiecują też, że przywołania nie
będzie, bo mogło zostać ogłoszone wcześniej, a tego aplikacja nie widzi. Wiersz NAJWAŻNIEJSZE podaje
do dwóch zakresów, a przy większej liczbie rozpiętość z najtrudniejszą godziną (23.12 pomijał 16:00,
godzinę największego niedoboru). Przy niedoborze wskazówka zawsze zaczyna od tego wiersza. Liczba
godzin „powyżej typowego zakresu” nie trafia do faktów doby z niedoborem: bez podanych godzin model
doklejał ją do godzin niedoboru. Termin wchodzi do klucza oceny, więc tekst pisze się od nowa, gdy
minie. Generator dostał `TZ: Europe/Warsaw`. Prompt 58.

**Bezpieczniki w walidatorze:** „może ogłosić” o dobie lub godzinach po terminie, nagłówek bez
niedoboru mimo ryzyka w oknie, tekst urwany w pół zdania. Dozwolony jest za to koniec najtrudniejszej
godziny („między 16:00 a 17:00”) i najbliższa wąska godzina: 12 z 13 odrzuceń „godzina spoza faktów”
w 72 godzinach dotyczyło poprawnych tekstów. Dziennik zapisuje `finish`, gdy model skończył inaczej
niż STOP, żeby dało się ustalić przyczynę urwanych odpowiedzi.

**Sprawdzenie.** 1521 testów, 20 sond mutacyjnych zabitych, instrukcja na żywych danych z 23.12
i osiem prób pisania z czterech sytuacji na innym małym modelu: osiem przyjętych. Na Gemini nie
sprawdzone przed wdrożeniem (klucz jest tylko w Actions), więc po wdrożeniu przejrzeć pierwszą dobę
w `data/summary-log.json`: udział odrzuceń nie powinien przekroczyć dotychczasowych ok. 20%.

## Świeżość danych i zmiana doby (23.12.2026, v3.93.5)

Przegląd działania aplikacji wykazał sześć usterek, a dwa niezależne przeglądy ich napraw jeszcze
piętnaście.

- **Stare dane podpisane bieżącą godziną.** Service worker oddawał zapamiętaną odpowiedź 200, a
  aplikacja stemplowała ją czasem odbioru. Prognoza omija teraz jego pamięć (`PSE_SW_CACHED`), czas
  pochodzi z chwili zapytania, pobranie z innego dnia ma datę („Ostatnie dane z 22.12, 23:56”),
  a dane starsze niż 12 h nie są już „świeże” w trakcie pobierania. Limit czasu: 15 s.
- **Cudza godzina jako bieżąca.** Zapasowe zapytanie obejmowało 200 najnowszych wierszy, więc
  pierwsza godzina danych udawała trwającą (ALARM z 16:00 o 0:30). Zapas obejmuje całe okno,
  a „teraz” to wyłącznie blok, który trwa.
- **Zmiana doby.** Wybrany dzień jest pamiętany jako data. Tekst AI znika po północy, bo jego „dziś”
  i „jutro” liczą się od dnia powstania. Odznaka nie liczy godzin z minionej doby.
- **Jeden rytm odświeżania** (`useRefreshBeat`): co 15 minut cały ekran, po awarii jedna próba po
  minucie, po powrocie sieci od razu. Nieudane odświeżenie niczego nie zdejmuje z ekranu; wyjątkiem
  jest Kompas po godzinie, bo PSE w 120 z 206 dni obniżało stopień w ciągu doby.
- **Powrót po uśpieniu.** Zapytanie wysłane tuż przed uśpieniem blokowało odświeżenie po powrocie,
  a jego stara odpowiedź zostawała na kwadrans; po limicie czasu ustępuje teraz nowemu. Zegar ekranu
  rusza od razu: przez pół minuty nagłówek mógł mówić OK o godzinie, w której aplikację zostawiono.
- **Strażnik tekstu AI** (`analiza-zywa.yml`) stosuje regułę karty, z dziś i poniżej 12 h, zamiast 15 h.
- Przeciąganie po słupkach i tabeli nie zmienia dnia; daty końca postojów w innym roku mają rok.

**Testy nie sięgają już do sieci** (`src/test/setup.ts`). Ponowiona próba po teście z awarią trafiała
do prawdziwego API PSE, a jej wynik do pamięci następnego testu.

**Sprawdzenie.** 1594 testy, 68 sond mutacyjnych, 31 scen strażnika wizualnego bez zmian, próby awarii
w Chromium i WebKit. Nie sprawdzone na prawdziwym iPhonie, także uśpienie w trakcie zapytania.

## Nocne niebo i świąteczny wygląd (23.12.2026, v3.94.0)

**Nocne niebo to tryb ciemny na stałe.** Czerń zastąpił granat z gradientem nieba (`body::before`,
tokeny `--d-sky-*`). To zwykłe wartości trybu ciemnego, bez związku z sezonem: po 6 stycznia nic
nie wraca. Kolory statusu bez zmian znaczenia; ciepłe pola na wykresach (fotowoltaika, Alarm, Uwaga)
dobrane osobno, bo na granacie szarzały.

**Świąteczny wygląd włącza się i wyłącza sam** (`src/utils/season.ts`, czas lokalny, co roku):

| Kiedy | Obrazek na końcu ekranu |
|---|---|
| 20.12 – 24.12 16:00 | życzenia świąteczne |
| 24.12 16:00 – 26.12 | pierwsza gwiazdka nad słupem |
| 27.12 – 6.01 | życzenia noworoczne |
| 31.12 18:00 – 1.01 6:00 | dodatkowo fajerwerki, tylko na obrazku |

- Sezon zmienia wyłącznie jasny motyw (`:root[data-season="zima"]`) i dokłada śnieg. Śnieg pada
  także przy UWAGA i ALARM (decyzja właściciela), ale za kartami; leży tylko na ich krawędziach.
- Pochylenie śniegu to prognoza generacji wiatrowej na bieżącą godzinę: 7400 MW, czyli 95. percentyl
  z 1801 godzin, daje pełną siłę. Bez prognozy pada z lekkim wiatrem.
- Wyłącznik „Świąteczny wygląd” w Ustawieniach. Przy ograniczeniu ruchu śnieg leży nieruchomo.
  Animacja staje przy ukrytej stronie, otwartych Ustawieniach i po 75 s bez dotknięcia.
- **Śnieg nie może zabrać ekranu.** Każde jego wywołanie idzie przez `harmlessly()` w `useSeason.ts`:
  wyjątek w efekcie Reacta zdejmował całą aplikację. Kod śniegu jest osobnym plikiem,
  uruchamianym tylko w sezonie.
- **Śnieg jest w pamięci service workera** (ok. 105 kB, raz). Ponawianie nieudanego pobrania nic by nie
  dało: Chromium i WebKit pamiętają porażkę `import()` do przeładowania strony i nie pytają sieci
  drugi raz, więc aplikacja otwarta bez zasięgu zostałaby bez śniegu do zamknięcia.
- Śnieg to `src/season/snow.js`, czysty JavaScript z własnymi typami w `snow.d.ts`. W testach
  podstawiony (`src/test/setup.ts`), żeby wyniki nie zależały od daty.

**Sprawdzenie.** 1624 testy, 31 scen strażnika wizualnego (ciemne wzorce przepisane na granat), trzy
niezależne przeglądy: wygląd śniegu, jego działanie i okablowanie w aplikacji. W zbudowanej wersji
sprawdzone w Chromium: aktualizacja z 3.93.5 i start bez sieci; w Chromium i WebKit: panel ustawień,
pasek offline i linia statusu przy padającym śniegu. Nie sprawdzone na prawdziwym iPhonie: płynność,
zużycie baterii, zgarnianie palcem.

**Zostaje na 3.94.1 (kosmetyka z przeglądu):** cień świeżego śniegu w jasnym motywie, szary śnieg
i okna na obrazku w ciemnym, iskry spłaszczające się przy opadaniu, blask gwiazdki.

## Śnieg do końca stycznia i kosmetyka (23.12.2026, v3.94.1)

Właściciel uznał 6 stycznia za zbyt wczesny koniec. Życzenia nadal kończą się 6 stycznia, a śnieg
i zimowe kolory zostają do 31 stycznia; od 7 stycznia na obrazku jest „Dobrej zimy.” (scena `zima`).
Przełącznik w Ustawieniach nazywa się teraz „Zimowy wygląd”, wybór użytkownika zostaje zapamiętany.

**Uwagi właściciela z pierwszej godziny:**
- *Obrazek węższy niż blok.* Miał sztywny limit 34 rem i stał wyśrodkowany w kolumnie. Ma teraz jej
  pełną szerokość; na szerokich ekranach proporcja mieści się między 2:1 a 2,5:1, tak by kolumny,
  gdy się da, kończyły się razem. Plik narysowany od nowa w 1488 px (92 kB).
- *Śnieg odrasta za szybko, a na start jest go od razu dużo.* Start z 30% wysokości zamiast 55%,
  narasta ze stałą 60 s. Miejsca zgarnięte pamięta kolumna śniegu (`swept`) i wracają ze stałą 240 s:
  po minucie leży tam 2,4 px zamiast 7,4 px.

**Z przeglądu:** bielszy śnieg w jasnym motywie (niskie czapy miały więcej cienia niż bieli), obrazek
w ciemnym z chłodnym odcieniem zamiast szarości i ze świecącymi oknami, iskry z osobną głową
i ogonem, jaśniejszy rdzeń gwiazdki, gwiazdka gaśnie od razu przy zmianie sceny, czapa obrazka
zostaje przy zmianie dnia. `isolation` usuwa się przy przenoszeniu modułu do aplikacji.

**Sprawdzenie.** 1626 testów, tempo śniegu zmierzone przed i po, obrazek przy zmianie dnia i sześciu
szerokościach okna w Chromium i WebKit: równy z kolumną, bez nachodzenia i bez drgań.

## Jak wyjątkowy jest dzień (23.12.2026, v3.95.0)

Pasek stoi w ALARM przez 85% czasu w dni robocze 7–22, więc czerwień nie odróżnia zwykłego ciasnego
dnia od takiego jak 3.12.2026, kiedy PSE ogłosiło przywołanie całego rynku (8:00–21:00). W karcie
„Alerty” jest teraz jedno zdanie o tym, gdzie najniższa rezerwa dnia (godziny 7–21) wypada wśród
60 ostatnich dni roboczych: „Najniższa rezerwa z 54 ostatnich dni roboczych.”, „Jedna z trzech
najniższych rezerw z …”, „Niższa rezerwa była w 11 z 54 …”.

**Reguła** (`src/utils/tloRezerwy.ts`, liczy telefon ze swoich danych):
- Porównanie tylko z odczytami **o tej samej porze** względem doby, bo prognoza dryfuje w dół. Skutek
  uboczny: zdanie nie mówi „o tej porze”, a któryś z porównywanych dni mógł później zejść niżej.
- Zawsze cała doba 7–21, także godziny, które już minęły, tak jak oś i lista w tej samej karcie.
- Zdanie jest od 14:00 dnia poprzedniego do 14:00 danego dnia, tylko przy dniu z alertami, tylko gdy
  PSE podało plan wymiany i jest co najmniej 20 porównywalnych dni.
- Liczy się chwila pobrania danych, nie zegar: bez sieci od południa to nadal popołudniowy odczyt.

**Pomiar (archiwum 7.09–23.12):** o 18:00 dnia poprzedniego „najniższa” wypadła na 2 z 50 dni (22.10
i 3.12; 3.12 już od 14:00), „w trójce” na 8. Rano danego dnia „najniższa” jest częstsza: o 8:00 4 dni
na 46, o 10:00 6 na 50.

**Zastrzeżenie: w archiwum jest jedno prawdziwe przywołanie.** To opis dnia, nie próg i nie zapowiedź.
Zdania nie czyta pasek, odznaka, progi ani prompt; pilnuje tego `tloRezerwyWiring.test.ts`. Gdy przybędzie
przywołań, można sprawdzić, czy miejsce w zestawieniu cokolwiek zapowiada.

**Plik `public/tlo-rezerwy.json`** (60 dni × 24 pory, 9 kB): generator dopisuje zamknięty dzień raz na
dobę po 14:00 (`writeBaseline`), a brakujący lub uszkodzony odbudowuje z archiwum. Nie wywołuje własnej
publikacji. Puste pory z 29.09–15.10 to prawdziwe przerwy w odczytach, nie błąd. Cofając wydanie przez
`git revert`, trzeba się liczyć z konfliktem na tym pliku (generator go zmienia); rozwiązanie: `git rm`.

**Z niezależnego przeglądu przed wdrożeniem, poprawione:**
- W ciągu dnia zdanie liczyło tylko godziny przed nami. 15.12 o 11:00 mówiło „niższa była w 3 z 50” nad
  wierszem z 9:00, który był najniższy ze wszystkich pięćdziesięciu.
- Tło zapisywało stan z pełnej godziny, a telefon używa go do :59. PSE koryguje prognozę o 16:00–16:15, więc
  do 17:00 każdy dzień wyglądał na bardziej wyjątkowy. Teraz pora to środek godziny (hh:30).

**W tym samym wydaniu:** rysowanie śniegu lżejsze dla telefonu przy tym samym wyglądzie (ok. 0,4 zamiast 0,5–1 ms
na klatkę przy spowolnionym procesorze); napis „1100 MW” schodzi pod linię, gdy tuż nad nią biegnie
„Wymagana” albo rezerwa (`labelCrowded`).

**Sprawdzenie.** Sondy mutacyjne: 29, dwie przeżyły pierwsze podejście i dostały własne testy. Generator na
kopii repozytorium: odbudowa od zera, dopisanie i powtórka dają ten sam plik co do bajtu. Trzy nowe sceny
strażnika. Właściciel uznał zdanie za mało widoczne („mało osób to zauważy”); przyjęte świadomie,
wyraźniejsza forma dopiero na życzenie.

## Czego dzień nauczył

1. **Zielony test nie jest testem sprawdzonym.** Każda nowa asercja sprawdzona mutacją — dziś
   kilkadziesiąt mutacji, z czego kilka przeżyło pierwsze podejście i wymusiło mocniejsze testy.
2. **Gdy model pisze coś niechcianego, sprawdzić najpierw, czy sami mu tego nie podaliśmy.** Zadziałało
   sześć razy. Najdobitniej: prompt podawał frazę „nie ma podstaw do przywołania" **siedem razy**,
   a powód **raz** — i model pisał to, co widział siedmiokrotnie.
3. **Nie żądać na wejściu tego, co odrzucamy na wyjściu.** Kazałem pisać „poniedziałek 17 sierpnia",
   a walidator odrzuca cyfry — każda odpowiedź leciała. Ten sam błąd co kiedyś przy progu 1100 MW,
   opisany w tym samym pliku.
4. **Rzadki błąd to argument za twardą odmową, nie za prośbą.** Liczba mnoga dnia tygodnia wypadła
   raz na 61 tekstów; prośba w instrukcji działałaby w większości przypadków, a błąd i tak w
   większości przypadków nie występował.
5. **Przegląd zbiorczy widzi to, czego nie widać po kolei.** Liczba mnoga wyszła z przeglądu 61
   tekstów naraz, nie z czytania karty. Tak samo cała historia jakości: wersje do 25 nazywały werdykt
   dwa razy przy 350–550 znakach, wersja 26 zeszła do jednego i 150 znaków.

## Środowisko

Node nie jest w `PATH`:

```bash
export PATH="$HOME/.local/nodejs/node-v24.19.0-darwin-arm64/bin:$PATH"
```

`gh` nie jest zainstalowane — zadań Actions nie da się uruchomić z tej maszyny. Wdrożenie skryptu
i promptu rozpoznaje się po odcisku oceny (`#vNN`) w `summary.json`, nie po nazwie bundla: zmiany
w generatorze nie zmieniają plików, które pobiera przeglądarka.

Przed wdrożeniem: `npm run typecheck && npm test && npm run build`, wzorce wizualne przepisane
i obejrzane przez `git status`, a każda nowa asercja sprawdzona mutacją.

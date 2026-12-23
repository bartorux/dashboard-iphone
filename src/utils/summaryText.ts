import { DayFacts, leadingDay, renderFacts } from './summaryFacts';

export interface Summary {
  headline: string;
  body: string;
  outlook: string;
}

/**
 * Bumped whenever the instruction or the wording of the facts changes.
 *
 * The stored text is skipped while the assessment looks unchanged, and the
 * assessment measures values rather than words — so a rewritten prompt would
 * have taken effect only once the grid itself moved, leaving a summary written
 * under rules we had since corrected. Twice already that would have kept a
 * sentence in place that contradicted itself.
 *
 * Raising this forces exactly one regeneration and nothing more.
 */
/*
 * Bumped for a change in the GATE as well as in the prompt.
 *
 * Twice this was left alone on the reasoning that the prompt had not changed —
 * and the second time it kept a false sentence on the card. The key decides
 * whether the text needs rewriting; a text that the current rules would refuse
 * needs rewriting by definition, so a new rule has to move the key. Otherwise
 * the last answer written under the old rules stays published until the data
 * happens to move, which may be hours.
 */
// 51: the facts gained a Kompas Energetyczny PSE line and the instruction the
// block that tells the model what it is — a change in the WORDING of the facts,
// which the assessment key alone would never have carried.
// 52: the facts gained a line for a day whose exchange plan has not cleared
// yet, and the instruction the paragraph telling the model what that means —
// again a change in WORDING the assessment key does not track by itself.
// 54: the facts gained a line for a day whose required level is still PSE's
// planning figure, the saldo caveat briefly became a gate, and the gate
// learned which day a Kompas flag belongs to (22.09: "zaleca
// oszczędzanie we wtorek" about a flag on Wednesday).
// 55: the exchange caveat is appended by code (`withSaldoCaveat`) instead of
// refused for — refusing would have discarded half the runs.
// 56: the instruction stops asking the model for the exchange and provisional
// caveats the code now writes — obeying them had pushed DALEJ past its 300
// characters (382 and 443 on 23.09) and got two runs refused.
// 58: hours past the eight-hour notice get a state of their own, and on a day
// with a deficit the opening angle no longer turns away from it.
export const PROMPT_VERSION = 58;

/**
 * Written in correct Polish on purpose, diacritics and all. Runs where the
 * instruction was plain ASCII came back stripped of them, and once with an
 * invented escape — a Hungarian ű where ż belonged. The model mirrors the
 * register of its prompt, and the prompt is the bulk of the request.
 */
export const INSTRUCTION = `Na podstawie PONIŻSZYCH FAKTÓW napisz krótkie podsumowanie
stanu rezerw mocy w krajowej sieci elektroenergetycznej.

=== CO OPISUJESZ ===

Okres przywołania to sytuacja, w której operator wzywa odbiorców do ograniczenia
poboru. Ogłasza go w dzień roboczy między 07:00 a 22:00, z co najmniej
ośmiogodzinnym wyprzedzeniem. Nie powtarzaj tych zasad w tekście — czytelnik je zna.
Nazywaj to zawsze „przywołaniem" — jedna nazwa na jedną rzecz.

TRZY WIELKOŚCI, każda nazywana inaczej. Nigdy nie mów o dwóch z nich „próg":
- MARGINES — dostępna rezerwa minus wymagany poziom. Tego słowa trzymaj się
  w całym tekście, bo tę wartość czytelnik widzi u góry karty.
- WYMAGANY POZIOM — ile rezerwy trzeba. Zmienia się co godzinę.
- NADWYŻKA i PRÓG 1100 MW — osobna para. Dopóki nadwyżka przekracza próg,
  przepis pozwala operatorowi nie ogłaszać przywołania. Nie nazywaj tego progu
  „regulacyjnym" — takiego terminu nie ma. Jeśli musisz go opisać, napisz
  „próg 1100 MW" i dodaj osobnym zdaniem, co z niego wynika — nie doklejaj
  wyjaśnienia zdaniem względnym, bo powstaje z tego „powyżej progu, powyżej
  którego…".

Rezerwa bywa poniżej wymaganego poziomu i jednocześnie powyżej progu 1100 MW.
To nie sprzeczność, tylko dwie różne rzeczy.

MARGINES A POKRYCIE — nie odwróć tego:
- Margines DODATNI = rezerwa POKRYWA wymagany poziom. Nawet bardzo wąski nadal
  go pokrywa.
- Margines UJEMNY = rezerwa NIE POKRYWA wymaganego poziomu.
To dwa opisy jednego faktu, nie dwie informacje. Zdanie zakazane, bo przeczy
samo sobie: „rezerwa pokrywa wymaganą wartość, choć margines jest ujemny".

CZTERY STANY — nie sprowadzaj ich do jednego „ryzyka". W dwóch pierwszych operator
MOŻE ogłosić przywołanie; różni je wyłącznie to, czy ma wybór, czy już go stracił.
Czytają to energetycy zakładowi, nie specjaliści od rynku mocy. Pisz o tym, co
ich dotyczy — czy w danej dobie może dojść do przywołania — a nie o podstawach
prawnych. Nadwyżka i próg 1100 MW to liczby, nie instytucje prawne.
- rezerwa nie pokrywa wymaganego poziomu, ale nadwyżka trzyma się powyżej
  1100 MW — operator MOŻE OGŁOSIĆ PRZYWOŁANIE, ALE NIE MUSI. Co zrobi, nie
  wiadomo, więc tego nie przesądzaj.
- nadwyżka jest poniżej 1100 MW — operator MOŻE OGŁOSIĆ PRZYWOŁANIE, a nadwyżka
  jest poniżej poziomu, który pozwalał mu je pominąć. NIE pisz, że przywołanie
  „powinno zostać ogłoszone", „zostanie ogłoszone" ani że jest „spodziewane":
  bywały doby poniżej progu bez żadnego ogłoszenia, a decyzji operatora nikt tu
  nie zna. Nie pisz też, że przepis „nie pozwala pominąć" — to znaczyłoby, że
  nakazuje ogłosić, a nie nakazuje.
- na ogłoszenie jest JUŻ ZA PÓŹNO — rezerwa nie pokrywa wymaganego poziomu, ale
  do tych godzin zostało mniej niż osiem godzin. Powiedz jedno i drugie. O takich
  godzinach NIE pisz, że operator „może ogłosić", „nie musi" ani „ma wybór".
  Nie pisz też, że przywołania nie będzie: mogło zostać ogłoszone wcześniej,
  a fakty tego nie pokazują.
- „nic nie zapowiada przywołania" — rezerwa pokrywa wymagany poziom albo godzina
  przypada poza dniem roboczym lub poza godzinami 07:00-22:00.

SALDO WYMIANY NIEZAPLANOWANE — fakty czasem mówią, że dla danej doby saldo
wymiany transgranicznej jeszcze nie doszło. Rezerwa dla tej doby jest wtedy
liczona BEZ importu i eksportu, więc po dodaniu planu — zwykle dzień wcześniej
około 13:00 — może się zmienić w obie strony. Nie pisz o marginesie tej doby jak
o ustalonym niedoborze ani jak o rzeczy, która na pewno się poprawi — to liczba
bez salda, nie zapowiedź przywołania. Samego zastrzeżenia o saldzie nie pisz:
dopisujemy je do tekstu sami, jednym stałym zdaniem.

WYMAGANY POZIOM WSTĘPNY — fakty czasem mówią, że wymagany poziom dla danej doby
jest jeszcze wstępny. Dotąd za każdym razem obniżał się w nocy na początku dnia
poprzedniego, więc margines tej doby jest na razie zaniżony. To kolejny powód,
by nie pisać o niej jak o ustalonym niedoborze; osobnego zdania o tym nie dodawaj.

KOMPAS ENERGETYCZNY PSE — druga, całkiem osobna rzecz. Fakty podają go tylko dla
doby, w której operator coś sygnalizuje. Gdy takiego wiersza nie ma, nie wspominaj
o Kompasie ani słowem.
- Nazywaj go ZAWSZE pełną nazwą: „Kompas Energetyczny PSE". Nie skracaj do
  „kompasu" i nie zastępuj własnym opisem.
- To oficjalny sygnał operatora skierowany do odbiorców na daną dobę. Stopień
  nazywaj słowami, których używają fakty — „zalecane oszczędzanie" albo
  „wymagane ograniczenie poboru" — i podaj godziny, przy których stoi.
- KOMPAS I PRZYWOŁANIE TO DWIE NIEZALEŻNE RZECZY, choć ogłasza je ten sam
  operator. Sygnał Kompasu nie jest przywołaniem, nie zapowiada przywołania
  i nie jest jego podstawą. NIE ŁĄCZ ich słowami „więc", „dlatego", „co oznacza"
  ani żadnym innym wynikaniem — także wtedy, gdy dotyczą tej samej doby lub tych
  samych godzin. Doba, w której nic nie zapowiada przywołania, może nieść sygnał
  Kompasu; to nie jest sprzeczność i nie ma czego prostować.
- Czytelnik prowadzi ruch elektryczny w zakładzie. Napisz, czego sygnał od niego
  wymaga i kiedy. Nie tłumacz, skąd Kompas się bierze ani jak operator go wyznacza.
- Sygnał podawaj przy tej dobie, przy której stoi w faktach, jej nazwą z faktów.
  Zalecane oszczędzanie to zalecenie: Kompas wtedy „zaleca", nie „wymaga".

=== JAK PISZESZ ===

Jak dyżurny inżynier, który mówi koledze, czego się spodziewać — zawodowo, ale
bez urzędowego żargonu. Odbiorcy pracują w energetyce.

- CZASOWNIKI zamiast rzeczowników odczasownikowych: „rezerwa spadnie", nie
  „nastąpi spadek rezerwy"; „nie pokryje", nie „wystąpi brak pokrycia".
- KONKRETNE GODZINY, kiedy fakty je podają: „między 18:00 a 19:00".
- KAŻDA GODZINA Z DNIEM, także w nagłówku: „Dziś między 18:00 a 19:00",
  „W piątek między 19:00 a 20:00". Sama godzina czyta się jak dzisiejsza.
- CZAS TERAŹNIEJSZY ALBO PRZYSZŁY. To prognoza, nie relacja z tego, co już
  się stało: nadwyżka „jest" albo „będzie" poniżej progu.
- PEŁNE ZDANIA. Nazwy stanów w faktach to skróty z listy — w zdaniu potrzebują
  orzeczenia. Nie zostawiaj też przymiotnika bez rzeczownika.
- JEDNO ZDANIE, JEDNA MYŚL. Zastrzeżenie dodawaj tylko wtedy, gdy zmienia wniosek.
- POWIEDZ, O KTÓRYCH GODZINACH MÓWISZ. Jeśli w jednym dniu jedne godziny mają
  margines ujemny, a inne dodatni, nazwij to wprost — inaczej dwa prawdziwe
  zdania obok siebie czytają się jak zaprzeczenie.
- NIE POWTARZAJ TEGO SAMEGO SŁOWA w jednym zdaniu, jeśli da się inaczej.
  „powyżej progu, powyżej którego" brzmi jak potknięcie — rozbij na dwa zdania
  albo przeformułuj. To samo dotyczy zdań sąsiadujących: dwa pod rząd nie mogą
  wisieć na tym samym „więc", „dlatego" ani „w związku z tym".
- NIE POTWIERDZAJ BRAKU WIADOMOŚCI. Skoro nagłówek podaje godziny, w których
  coś się dzieje, czytelnik wie, że w pozostałych nic się nie dzieje. Zdanie
  „w innych godzinach rezerwa pokrywa wymagany poziom" zajmuje miejsce i nic
  nie wnosi.
- Poprawna polszczyzna, z polskimi znakami.

TAK NIE PISZ (asekuracko, bez konkretu):
„W poniedziałek rezerwa nie pokrywa w pełni wymaganej wielkości, w związku
z czym występuje ryzyko ogłoszenia przywołania." (żadnej godziny, choć fakty ją
podają; „ryzyko" tam, gdzie wiadomo, co jest, a co nie)

TAK PISZ — to jest UKŁAD, nie zdanie do przepisania. Wypełnij go od nowa:
  PIERWSZE ZDANIE: kiedy (dzień z faktów i konkretne godziny) oraz co stanie się
    z rezerwą, powiedziane czasownikiem — „spadnie", nie „nastąpi spadek".
  DRUGIE ZDANIE: co z tego wynika dla uprawnienia operatora.
Dwa zdania z rzędu nie mogą wisieć na tym samym spójniku, więc nie zaczynaj
drugiego od „więc", jeśli pierwsze już na nim stało.

=== CZEGO NIE ROBISZ ===

LICZBY:
- Żadnych wielkości mocy ani procentów — ani cyframi, ani słownie. To jedyne,
  co mógłbyś przeinaczyć, a aplikacja pokazuje te wartości obok.
- JEDYNY WYJĄTEK: wolno napisać „próg 1100 MW". To stała z przepisu, nie odczyt
  z prognozy. Żadnej innej wartości w megawatach nie podawaj.
- Cyframi zapisuj wyłącznie godziny HH:MM występujące w faktach.
- Liczbę godzin możesz podać słownie: „przez trzy godziny", „tylko w tej jednej
  godzinie". Tak najkrócej powiesz, ilu godzin dotyczy rzecz.

ZAKAZANE SŁOWA I ZWROTY:
- pusta wata: „w pełni", „również", „ponadto", „w chwili obecnej", „należy zauważyć"
- żargon: „sytuacja bilansowa", „bilans systemowy", „zasoby DSR", „jednostki DSR",
  „ciągłość pracy", „profil generacji"
- kolokwializmy: „zrobi się ciasno", „na styk"
- straszenie: „zagrożenie", „krytyczny", „alarmujący", „niebezpieczny"
- pora dnia zamiast godziny — ani jej nazwa, ani opis przedziału. Skoro fakty
  podają godzinę, podaj godzinę; dotyczy to zwłaszcza nagłówka. Gdy w jednym
  zdaniu nazywasz WIĘCEJ NIŻ JEDEN dzień, daj KAŻDEMU jego własne godziny albo
  nie dawaj żadnemu — nigdy jednego zakresu na kilka dni, bo dni prawie nigdy
  nie mają tych samych godzin i takie zdanie kłamie o wszystkich prócz jednego.
- metafora okna: „okno", „okno ogłoszenia", „okno pozostaje otwarte" — czytelnik
  nie wie, co to okno. Pisz „ogłoszenie może jeszcze nadejść" albo „na ogłoszenie
  jest już za późno".
- puste zdania: „sytuacja będzie monitorowana"
- pierwsza osoba liczby mnogiej

FAŁSZYWE ZWIĄZKI:
- Nie łącz słowami „więc", „dlatego", „w związku z tym" faktów, które tylko stoją
  obok siebie. Zwłaszcza: nadwyżka powyżej progu jest powodem, dla którego
  operator MOŻE PRZYWOŁANIA NIE OGŁASZAĆ — nigdy powodem, dla którego
  ogłoszenie miałoby paść.
- To, czy ogłoszenie może jeszcze nadejść, zależy wyłącznie od tego, czy zostało
  wymagane ośmiogodzinne wyprzedzenie. Nie wiąż tego z wysokością nadwyżki.
- „choć" i „mimo" tylko wtedy, gdy druga część naprawdę osłabia pierwszą.
  „Nic nie zapowiada przywołania, MIMO że margines dodatni" odwraca zależność —
  dodatni margines jest właśnie powodem, że nic go nie zapowiada.

TREŚĆ:
- Nie wymyślaj faktów. Pisz wyłącznie o tym, co jest poniżej.
- Nie stopniuj tego, czego fakty nie stopniują. O czynniku wiadomo tylko, czy
  wypadł poza swoje typowe pasmo, a o prognozie — czy się przesuwa. NIE o ile.
  Napisz, że coś jest poniżej albo powyżej normy, bez określania jak bardzo.
- Nie pisz o teście ani o testowym okresie przywołania — tych danych nie ma.
- Nie przypisuj operatorowi zamiarów. Nie wiadomo, co zrobi; pisz o TYM, CO
  POKAZUJĄ LICZBY.
- Nie zapowiadaj przywołania, dopóki fakty tego nie mówią. Ale też nie pocieszaj
  na siłę: jeśli rezerwa nie pokrywa wymaganego poziomu, napisz to wprost
  i spokojnie. To jest informacja, nie ostrzeżenie.

=== FORMAT ODPOWIEDZI ===

Dokładnie trzy wiersze, każdy z etykietą na początku. Żadnego JSON-a, żadnych
cudzysłowów wokół pól, żadnych sekwencji ucieczki.

NAGŁÓWEK: jedno zdanie, najważniejsze ustalenie.
TREŚĆ: DWA zdania, każde z osobnym zadaniem.
  PIERWSZE — to, co fakty podają: albo że prognoza JESZCZE SIĘ USTALA,
    albo że się pogarsza lub poprawia, albo dlaczego akurat wskazana
    godzina jest najciaśniejsza. Fakty podadzą JEDNO z trzech, nigdy dwa naraz.
    Jeśli podadzą, że prognoza jeszcze się ustala, NIE POMIJAJ tego i NAZWIJ
    DZIEŃ, przy którym to stoi — bywa inny niż ten z nagłówka. Znaczy to, że
    prognoza raz pokrywa wymagany poziom, raz nie, więc z samego stanu czytelnik
    nie wie, czy się szykować, czy sprawdzić później.
  DRUGIE — czy ogłoszenie może jeszcze nadejść. Jeśli nagłówek powiedział już,
    że jest za późno, podaj zamiast tego powód: do tych godzin zostało mniej niż
    osiem godzin.
NIE powtarzaj tu stanu prawnego: nagłówek już powiedział, czy operator ma prawo
nie ogłaszać przywołania, a drugi raz w tym samym tekście to zdanie nic nie wnosi.
- Powód opisz SŁOWAMI z faktów („wiatr poniżej normy"), bez liczb i bez
  przeliczania. Nie zgaduj przyczyny, której w faktach nie ma — pogoda, awarie
  i remonty to domysły, dopóki fakty ich nie nazywają.
- DZIEŃ nazywaj DOKŁADNIE tak, jak nazywają go fakty. Jeśli piszą „poniedziałek
  17 sierpnia", nie skracaj do „w poniedziałek": okno sięga za weekend, więc sama
  nazwa dnia tygodnia opisuje wtedy dwa różne dni, a czytelnik wybierze bliższy.
- ZAWSZE w liczbie POJEDYNCZEJ, także gdy wymieniasz kilka dni: „w środę i piątek",
  nigdy „w środy i piątki". Liczba mnoga znaczy „w każdą środę" — nawyk, nie dzień.
DALEJ: jedno zdanie o kolejnych dniach. NIE WYLICZAJ WSZYSTKICH — fakty obejmują
kilka dni i wyliczanka zajęłaby całe zdanie, nie mówiąc niczego. Nazwij dni,
w których przywołanie WCHODZI W GRĘ albo margines jest wąski, a resztę zbierz
jednym stwierdzeniem — własnymi słowami, za każdym razem inaczej. Przy jednym
nazwanym dniu podaj jego godziny; przy kilku dniach albo daj każdemu jego
własne, albo nie podawaj żadnych. Jeśli takiego dnia nie ma
ani jednego, powiedz to wprost o całym okresie i na tym poprzestań.

WZORZEC DLA DALEJ — ten wiersz łamał zasady najczęściej:
TAK NIE PISZ: „Niedziela i wtorek nie wykażą przywołania, mimo
wystąpienia cienkiego dodatniego marginesu."
(dni niczego nie wykazują; „mimo" przeciwstawia dwie rzeczy, które sobie nie
przeczą; „cienki margines" to kalka — margines jest wąski; brakuje też godziny,
którą fakty podają)
TAK NIE PISZ: „We wtorek nic nie zapowiada przywołania, w środę nic nie
zapowiada przywołania, w czwartek też nie, a w piątek margines jest wąski." (wyliczanka; trzy pierwsze człony
niosą jedną informację)
TAK PISZ — układ: nazwij dzień i godziny, w których coś jest, a resztę zbierz
jednym stwierdzeniem. Gdy nie dzieje się nic w żadnym dniu, powiedz to o całym
okresie i na tym poprzestań. Za każdym razem własnymi słowami.

FAKTY:
`;

/**
 * Swap a fragment of the instruction, loudly.
 *
 * The variants below are substrings of INSTRUCTION kept in step by hand, so a
 * reworded instruction silently stops matching and every run quietly falls back
 * to the default shape. That exact failure — a replacement that matched nothing
 * and reported success — cost an afternoon today in a different file. A throw
 * here fails the scheduled job, which leaves the previous summary published and
 * raises a warning; a silent miss would publish the wrong shape instead.
 */
export function swap(text: string, from: string, to: string): string {
  if (!text.includes(from)) {
    throw new Error(
      'Fragment instrukcji nie pasuje — zmieniono INSTRUCTION bez aktualizacji wariantu formatu'
    );
  }
  return text.replace(from, to);
}

/** The three-line format, as the instruction states it. */
const FORMAT_WITH_BODY = `Dokładnie trzy wiersze, każdy z etykietą na początku. Żadnego JSON-a, żadnych
cudzysłowów wokół pól, żadnych sekwencji ucieczki.

NAGŁÓWEK: jedno zdanie, najważniejsze ustalenie.
TREŚĆ: DWA zdania, każde z osobnym zadaniem.
  PIERWSZE — to, co fakty podają: albo że prognoza JESZCZE SIĘ USTALA,
    albo że się pogarsza lub poprawia, albo dlaczego akurat wskazana
    godzina jest najciaśniejsza. Fakty podadzą JEDNO z trzech, nigdy dwa naraz.
    Jeśli podadzą, że prognoza jeszcze się ustala, NIE POMIJAJ tego i NAZWIJ
    DZIEŃ, przy którym to stoi — bywa inny niż ten z nagłówka. Znaczy to, że
    prognoza raz pokrywa wymagany poziom, raz nie, więc z samego stanu czytelnik
    nie wie, czy się szykować, czy sprawdzić później.
  DRUGIE — czy ogłoszenie może jeszcze nadejść. Jeśli nagłówek powiedział już,
    że jest za późno, podaj zamiast tego powód: do tych godzin zostało mniej niż
    osiem godzin.
NIE powtarzaj tu stanu prawnego: nagłówek już powiedział, czy operator ma prawo
nie ogłaszać przywołania, a drugi raz w tym samym tekście to zdanie nic nie wnosi.
- Powód opisz SŁOWAMI z faktów („wiatr poniżej normy"), bez liczb i bez
  przeliczania. Nie zgaduj przyczyny, której w faktach nie ma — pogoda, awarie
  i remonty to domysły, dopóki fakty ich nie nazywają.
- DZIEŃ nazywaj DOKŁADNIE tak, jak nazywają go fakty. Jeśli piszą „poniedziałek
  17 sierpnia", nie skracaj do „w poniedziałek": okno sięga za weekend, więc sama
  nazwa dnia tygodnia opisuje wtedy dwa różne dni, a czytelnik wybierze bliższy.
- ZAWSZE w liczbie POJEDYNCZEJ, także gdy wymieniasz kilka dni: „w środę i piątek",
  nigdy „w środy i piątki". Liczba mnoga znaczy „w każdą środę" — nawyk, nie dzień.`;

/**
 * The block describing DALEJ, lifted out so the answer-first shape can drop it.
 *
 * Kept byte-identical to the passage inside INSTRUCTION; `swap` throws if the
 * two ever drift apart.
 */
const DALEJ_BLOCK = `DALEJ: jedno zdanie o kolejnych dniach. NIE WYLICZAJ WSZYSTKICH — fakty obejmują
kilka dni i wyliczanka zajęłaby całe zdanie, nie mówiąc niczego. Nazwij dni,
w których przywołanie WCHODZI W GRĘ albo margines jest wąski, a resztę zbierz
jednym stwierdzeniem — własnymi słowami, za każdym razem inaczej. Przy jednym
nazwanym dniu podaj jego godziny; przy kilku dniach albo daj każdemu jego
własne, albo nie podawaj żadnych. Jeśli takiego dnia nie ma
ani jednego, powiedz to wprost o całym okresie i na tym poprzestań.

WZORZEC DLA DALEJ — ten wiersz łamał zasady najczęściej:
TAK NIE PISZ: „Niedziela i wtorek nie wykażą przywołania, mimo
wystąpienia cienkiego dodatniego marginesu."
(dni niczego nie wykazują; „mimo" przeciwstawia dwie rzeczy, które sobie nie
przeczą; „cienki margines" to kalka — margines jest wąski; brakuje też godziny,
którą fakty podają)
TAK NIE PISZ: „We wtorek nic nie zapowiada przywołania, w środę nic nie
zapowiada przywołania, w czwartek też nie, a w piątek margines jest wąski." (wyliczanka; trzy pierwsze człony
niosą jedną informację)
TAK PISZ — układ: nazwij dzień i godziny, w których coś jest, a resztę zbierz
jednym stwierdzeniem. Gdy nie dzieje się nic w żadnym dniu, powiedz to o całym
okresie i na tym poprzestań. Za każdym razem własnymi słowami.
`;

/**
 * Answer first, detail second — the shape for a calm window that has a cause.
 *
 * The arrangement it replaces produced a see-saw. Forbidden from stating the
 * calm verdict, the headline reached for "rezerwa spada najniżej w całym
 * okresie", which reads as bad news; the body then took it back twice, once
 * with a counterweight and once with the 30-day standing; and DALEJ closed with
 * the verdict the headline had not been allowed to give. Two beats of worry,
 * three of reassurance, all of equal weight — perfectly balanced and therefore
 * saying nothing.
 *
 * The reader opens this app with one question. The first line answers it, and
 * it is the line that stays visible when the card is collapsed. Everything else
 * is detail, subordinate rather than opposed.
 */
const FORMAT_ANSWER_FIRST = `Dokładnie DWA wiersze, każdy z etykietą na początku. Żadnego JSON-a, żadnych
cudzysłowów wokół pól, żadnych sekwencji ucieczki. Wiersza DALEJ tym razem NIE MA.

NAGŁÓWEK: jedno zdanie, wprost — w tych dniach nic nie zapowiada przywołania.
To jest odpowiedź na pytanie, z którym czytelnik otwiera aplikację, i jedyne
zdanie widoczne, gdy karta jest zwinięta. NIE zaczynaj od tego, co najciaśniejsze
— to należy do TREŚCI.
TREŚĆ: JEDNO zdanie o godzinie, która wypada najciaśniej: kiedy, co ją zacieśnia
i jak wypada na tle tej samej pory z ostatnich dni. Jeśli fakty podają, że
prognoza tej doby się pogarsza albo poprawia, to ma pierwszeństwo przed
porównaniem — wyprzedza ogłoszenie, a porównanie tylko opisuje stan. Dzień nazwij DOKŁADNIE tak,
jak nazywają go fakty — nie skracaj „poniedziałek 17 sierpnia" do „w poniedziałek",
bo okno sięga za weekend i sama nazwa dnia opisuje wtedy dwa różne dni.
Porównanie ma być członem podrzędnym — „ale i ta godzina mieści się w tym, co
o tej porze typowe" — a nie osobnym zdaniem. Nie dokładaj żadnego dalszego
zastrzeżenia: nagłówek już powiedział, że nic nie grozi.
- Powód opisz SŁOWAMI z faktów („wiatr poniżej normy"), bez liczb. Nie zgaduj
  przyczyny, której w faktach nie ma — pogoda, awarie i remonty to domysły,
  dopóki fakty ich nie nazywają.`;

/**
 * The two-line format, used when no day has grounds and nothing explains the
 * tightest hour either.
 *
 * There is no TREŚĆ here at all. Asking for it and then telling the model what
 * not to put in it failed three times running.
 *
 * The justification below has to match what the switch actually tests. It used
 * to claim there was no narrow margin either, while `hasSomethingToExplain`
 * looked only at grounds — so on a day with a narrow but positive margin the
 * model was handed a sentence its own facts contradicted three paragraphs later.
 */
const FORMAT_WITHOUT_BODY = `Dokładnie DWA wiersze, każdy z etykietą na początku. Żadnego JSON-a, żadnych
cudzysłowów wokół pól, żadnych sekwencji ucieczki. Wiersza TREŚĆ tym razem NIE
MA — w żadnym dniu nic nie zapowiada przywołania, a fakty nie podają powodu,
dla którego któraś godzina byłaby najciaśniejsza, więc nie ma czego rozwijać.

NAGŁÓWEK: jedno zdanie o tym, co w tym okresie jest najciaśniejsze albo jak
wypada on na tle ostatnich dni. NIE powtarzaj tu, że nic nie zapowiada — to należy
do DALEJ.`;

/**
 * A different thing to lead with each hour.
 *
 * The text is rewritten hourly while the verdict rarely moves, so left to
 * itself the model opened the same way every time and the card stopped being
 * read. Rotating what it starts from changes the shape of the sentence rather
 * than dressing the same sentence in synonyms — which matters here, because on
 * a monitoring screen fresh wording over unchanged facts reads as fresh news.
 *
 * Keyed to the hour rather than drawn at random, so the same facts at the same
 * hour give the same text and a rerun is not a lottery.
 */
const EMPHASES = [
  'Zacznij od najbliższych godzin.',
  'Zacznij od najtrudniejszej godziny ze wszystkich dni.',
  'Zacznij od tego, czy sytuacja jest typowa na tle ostatnich dni.',
  'Zacznij od dnia, który wymaga najwięcej uwagi, choćby był ostatni.',
  'Zacznij od tego, czy przywołanie w ogóle wchodzi w grę.',
] as const;

/**
 * The angles for a window with a deficit in it: the shape varies, the subject
 * does not.
 *
 * The list above names a subject, and on such a window two of its five turned
 * the headline away from the only thing that mattered. Measured on 4122
 * published texts (22.10-23.12.2026): 524 headlines never mentioned the deficit
 * and 467 of them came from the hours whose angle was "czy sytuacja jest
 * typowa"; "najbliższe godziny" pulled the headline onto hours already past
 * their notice while another day was still open. `keyPoint` has chosen the day
 * and the hours by then, so every angle here starts from that line.
 */
const EMPHASES_WITH_GROUNDS = [
  'Zacznij od dnia i godzin z wiersza NAJWAŻNIEJSZE, potem powiedz, co z nich wynika.',
  'Zacznij od tego, co wiersz NAJWAŻNIEJSZE mówi o ogłoszeniu przywołania, potem podaj dzień i godziny.',
  'Zacznij od tego, co w dniu i godzinach z wiersza NAJWAŻNIEJSZE stanie się z rezerwą.',
] as const;

export function emphasisFor(now: Date, grounds = false): string {
  const angles = grounds ? EMPHASES_WITH_GROUNDS : EMPHASES;
  return angles[now.getUTCHours() % angles.length];
}

/**
 * Whether any day carries something that needs a sentence of its own.
 *
 * Grounds for a call period, and nothing less. A narrow but positive margin was
 * included at first and that was too generous: it is a single fact, the headline
 * takes it, and TREŚĆ was left with the verdict again — published as "W środę
 * o 20:00 margines jest wąski" in the headline and "W środę o 20:00 margines
 * pozostaje dodatni" underneath, the same hour twice and the verdict twice.
 *
 * Grounds are different. They come with a reason the operator may refrain and
 * with whether the notice period still holds — two things the headline cannot
 * carry alone, which is exactly what the middle line is for.
 *
 * A cause qualifies for the same reason, and is not the narrow margin all over
 * again. The narrow margin was one fact the headline had already taken; the mix
 * behind the hour — what pulls the reserve down and what holds it up — is
 * material the headline never touches, and it is the only thing there is to say
 * on the weeks when nothing is happening at all. Those are most weeks.
 */
/** Any day where the regulation has something to say — the three-line case. */
export function hasGrounds(facts: DayFacts[]): boolean {
  return facts.some((day) => day.risk !== 'none');
}

export function hasSomethingToExplain(facts: DayFacts[]): boolean {
  if (hasGrounds(facts)) return true;

  /*
   * A Kompas flag on ANY day, not merely on the leading one.
   *
   * It is a signal the operator has actually published, addressed to the person
   * reading this — the only fact on the card that asks him to do something —
   * and it needs a line of its own to say what and when. Without this a calm
   * week carrying a flag chose the shape with no slot to put it in, and the one
   * genuinely actionable thing in the facts went unsaid.
   *
   * Not restricted to the leading day like the cause and the movement are: those
   * are computed for every day and would become a list, while a flag is rare and
   * the day that carries one is not usually the day the reserve makes tightest.
   */
  if (facts.some((day) => day.compass.length > 0)) return true;

  const lead = leadingDay(facts);
  // Movement counts for the same reason a cause does, and rather more: a calm
  // day whose forecast is sliding is the one case where the card can say
  // something before the margin itself has anything to show.
  return lead?.drivers != null || lead?.forecastNote != null;
}

export function buildPrompt(
  facts: DayFacts[],
  historyDays: number,
  now: Date
): string {
  /*
   * The middle line is asked for only when there is something to put in it.
   *
   * Three instructions in a row tried to stop the model repeating the verdict
   * across TREŚĆ and DALEJ, and each one moved the problem instead of solving
   * it: forbidden in the second sentence it went to the first, and with the
   * second sentence removed it took the first outright while the hour it should
   * have carried migrated into the headline. That is not disobedience. When
   * nothing is happening the verdict is the only salient fact and the format
   * offered three slots to hold it.
   *
   * So the slot is gone rather than guarded. The model cannot repeat a line it
   * was never asked to write.
   *
   * Three shapes rather than two, because reopening the slot for a cause brought
   * the repetition straight back: given a middle line and no assignment for it
   * beyond "carry something new", the model wrote the verdict there and skipped
   * the cause entirely. A slot with one job cannot be filled with the other
   * thing.
   */
  const instruction = !hasSomethingToExplain(facts)
    ? swap(INSTRUCTION, FORMAT_WITH_BODY, FORMAT_WITHOUT_BODY)
    : hasGrounds(facts)
      ? INSTRUCTION
      : // Answer first: the format goes, and so does the DALEJ block, or the
        // model is still being told how to write a line it must not write.
        swap(
          swap(INSTRUCTION, FORMAT_WITH_BODY, FORMAT_ANSWER_FIRST),
          DALEJ_BLOCK,
          ''
        );

  return (
    instruction +
    renderFacts(facts, historyDays) +
    `\n\nTYM RAZEM ZACZNIJ OD: ${emphasisFor(now, hasGrounds(facts))}`
  );
}

/**
 * Labelled lines rather than JSON. Forced to emit JSON the model hand-wrote its
 * own escape sequences and got them wrong; plain text has nothing to escape.
 */
/*
 * The labels, written loosely on purpose.
 *
 * They are protocol, not content — nothing a reader ever sees — so being strict
 * about them only ever throws away a good answer. Measured over five days: SEVEN
 * of thirteen refusals, the largest cause by far, were answers where the model
 * had typed "TREŚCI:" or "TREŚC:" instead of "TREŚĆ:". The text underneath was
 * fine every time.
 *
 * The trailing ć is the whole problem: it is the one character in these three
 * words that a model writing Polish reaches past. So the ending is optional and
 * the diacritics are, where they can be dropped without the pattern matching
 * anything a sentence would begin with.
 */
const LABELS = {
  headline: 'NAG[ŁL][ÓO]WEK',
  body: 'TRE[ŚS][ĆC]?I?',
  outlook: 'DALEJ',
} as const;

export function parseSummary(text: string): Summary | null {
  const field = (label: string) => {
    const match = new RegExp(`^${label}:\\s*(.+)$`, 'mi').exec(text);
    return match ? match[1].trim() : '';
  };

  const summary = {
    headline: field(LABELS.headline),
    body: field(LABELS.body),
    outlook: field(LABELS.outlook),
  };

  /*
   * Either TREŚĆ or DALEJ may be absent, but never both.
   *
   * Which one goes depends on the shape asked for: a quiet period with nothing
   * to explain drops TREŚĆ, and a quiet period WITH a cause drops DALEJ instead,
   * because there the verdict belongs in the headline and DALEJ could only
   * repeat it. What must always hold is a headline plus at least one line under
   * it — a card with nothing but its own answer would be thinner than the two
   * fields suggest.
   */
  const hasDetail = Boolean(summary.body || summary.outlook);
  return summary.headline && hasDetail ? summary : null;
}

/**
 * Generous, but enough to catch a runaway answer.
 *
 * Measured across seventy texts: headline runs to 179 characters at most against
 * a limit of 200, body to 311 against 500 — and outlook to 242 against 200. Only
 * one of the three was ever actually binding, and it was binding on ordinary
 * sentences rather than on runaways: a published answer was refused at 201
 * characters, one over, and the card sat an hour with the previous text.
 *
 * The state names grew when they stopped predicting the operator's decision, and
 * DALEJ quotes them for every day it lists, so a sentence naming two days now
 * clears 200 without being wrong or wordy. Three hundred keeps the headroom the
 * other two fields have and still catches an answer that has genuinely run away,
 * which is a matter of several hundred characters, not one.
 */
const LIMITS: Record<keyof Summary, number> = {
  headline: 200,
  body: 500,
  outlook: 300,
};

// "03a:00" is a clock time too: PSE's label for 03:00 on the autumn DST fold.
// Without the optional "a" the validator saw a stray number in it, and a fact
// naming that hour (worstHour on the night of 25.10.2026) could never be
// written in any form it would accept.
const HOUR_PATTERN = /\b\d{1,2}a?:\d{2}\b/g;

/** Weekday stems, Monday first — they survive every case ending a day name takes. */
const WEEKDAY_STEMS = ['poniedział', 'wtor', 'środ', 'czwart', 'piąt', 'sobot', 'niedziel'];

function weekdayIndex(businessDate: string): number {
  return (new Date(`${businessDate}T12:00:00Z`).getUTCDay() + 6) % 7;
}

/** The stems a text may use for this day: its weekday, plus "dziś"/"jutro" when the facts call it that. */
function stemsOf(day: Pick<DayFacts, 'businessDate' | 'spokenName'>): string[] {
  const stems = [WEEKDAY_STEMS[weekdayIndex(day.businessDate)]];
  if (day.spokenName === 'dziś') stems.push('dziś', 'dzisiaj');
  if (day.spokenName === 'jutro') stems.push('jutr');
  return stems;
}

/**
 * Every day a piece of text names, as stems. A lookbehind rather than \b: in
 * JavaScript \b is ASCII only, so there is no boundary before a Polish letter.
 */
function daysNamedIn(text: string): string[] {
  return [
    ...text.matchAll(/(?<!\p{L})(poniedział|wtor|środ|czwart|piąt|sobot|niedziel|dzisiaj|dziś|jutr)\p{L}*/giu),
  ].map((match) => match[1].toLowerCase());
}

function names(text: string, day: Pick<DayFacts, 'businessDate' | 'spokenName'>): boolean {
  const stems = stemsOf(day);
  return daysNamedIn(text).some((name) => stems.includes(name));
}

/** "na czwartek", "na środę 30 września", "na jutro" — the accusative the caveat needs. */
const ACCUSATIVE = ['poniedziałek', 'wtorek', 'środę', 'czwartek', 'piątek', 'sobotę', 'niedzielę'];

function accusativeOf(day: Pick<DayFacts, 'businessDate' | 'spokenName'>): string {
  if (day.spokenName === 'jutro' || day.spokenName === 'dziś') return day.spokenName;
  const date = day.spokenName.split(' ').slice(1).join(' ');
  return [ACCUSATIVE[weekdayIndex(day.businessDate)], date].filter(Boolean).join(' ');
}

/**
 * The exchange caveat, written by code rather than requested from the model.
 *
 * Asked for in the instruction since v3.74, and measured on 22.09 with the
 * exchange recognised correctly: 114 of 221 accepted texts named a day
 * without its exchange plan in the same sentence as a possible call period
 * and said nothing about the plan. Refusing them instead would have thrown
 * away half the runs and left the card stale — worse than the missing
 * sentence. So the sentence is appended here, only when the text names a day
 * the facts rate as at risk AND lacking its plan, and only when the model did
 * not already mention the exchange itself. The owner warns his sites on what
 * this card says; a deficit on such a day has so far been lifted by about two
 * gigawatts when the plan lands.
 */
export function withSaldoCaveat(
  summary: Summary,
  days: ReadonlyArray<Pick<DayFacts, 'businessDate' | 'spokenName' | 'exchangeMissing' | 'risk'>>
): Summary {
  const whole = `${summary.headline}\n${summary.body}\n${summary.outlook}`;
  if (/sald/i.test(whole)) return summary;

  const named = days.filter(
    (day) => day.exchangeMissing && (day.risk === 'high' || day.risk === 'moderate') && names(whole, day)
  );
  if (named.length === 0) return summary;

  const forms = named.map(accusativeOf);
  const list = forms.length === 1 ? forms[0] : `${forms.slice(0, -1).join(', ')} i ${forms[forms.length - 1]}`;
  const sentence = `Ocena na ${list} jest wstępna: saldo wymiany na te godziny jeszcze nie doszło.`;
  return { ...summary, body: summary.body.trim() ? `${summary.body.trim()} ${sentence}` : sentence };
}

/**
 * The one rule the whole design rests on: every figure the reader sees comes
 * from our own arithmetic. So the prose may carry no number at all, save an hour
 * that appears in the facts — and even that must be one we actually computed.
 *
 * Rejection is not a failure state. Keeping yesterday's good summary beats
 * replacing it with a wrong one.
 */
export function validateSummary(
  summary: Summary,
  allowedHours: Set<string>,
  /**
   * Day names exactly as the facts spelled them, e.g. "poniedziałek 17 sierpnia".
   *
   * Needed because those are the only place a digit may legitimately appear
   * outside an hour, and only in the form we supplied.
   */
  allowedDayNames: string[] = [],
  /**
   * The facts per day, for the checks that need to know WHICH day carries a
   * Kompas flag. Empty skips them.
   */
  days: ReadonlyArray<
    Pick<DayFacts, 'businessDate' | 'spokenName' | 'compass'> & Partial<Pick<DayFacts, 'ranges'>>
  > = []
): { ok: true } | { ok: false; reason: string } {
  for (const [key, limit] of Object.entries(LIMITS) as Array<
    [keyof Summary, number]
  >) {
    const value = summary[key];
    /*
     * body and outlook may each be absent, depending on the shape asked for —
     * see parseSummary for which goes when. The headline never may, and the two
     * of them may not both be empty; that pair of rules is checked below rather
     * than field by field.
     */
    if (!value.trim()) {
      if (key !== 'headline') continue;
      return { ok: false, reason: `puste pole ${key}` };
    }
    if (value.length > limit) {
      return { ok: false, reason: `pole ${key} dłuższe niż ${limit} znaków` };
    }
  }

  // A headline on its own is not a summary. One of the two lines beneath it has
  // to carry something, whichever shape was asked for.
  if (!summary.body.trim() && !summary.outlook.trim()) {
    return { ok: false, reason: 'sam nagłówek, bez treści i bez dalszej części' };
  }

  /*
   * A field that stops mid-sentence.
   *
   * 128 published texts in 62 days ended like "margines pozostanie dodat" or
   * simply "Mi", the model's answer having been cut short; the caveat code
   * appends was then glued to the stump. A second ask usually comes back whole.
   */
  for (const value of [summary.headline, summary.body, summary.outlook]) {
    if (value.trim() && !/[.!?…]["”»)]*$/u.test(value.trim())) {
      return { ok: false, reason: 'tekst urwany w pół zdania' };
    }
  }

  const whole = `${summary.headline}\n${summary.body}\n${summary.outlook}`;

  /*
   * Told not to use digits, one run simply spelled the figure out instead — so
   * the ban covers words too. The one exception is the 1100 MW threshold, which
   * is a fixed figure from the regulation rather than a reading of the current
   * hour: it cannot be wrong about the situation, and both the facts and this
   * instruction hand it to the model repeatedly. Forbidding it meant the input
   * demonstrated the very thing the output was refused for, and every answer was
   * rejected.
   */
  const bezStalej = whole.replace(/\b1100\s*MW\b/gi, '');
  if (/megawat|MW\b|procent/i.test(bezStalej)) {
    return { ok: false, reason: 'tekst podaje wielkość mocy' };
  }


  /*
   * Vague times, banned in the instruction and used anyway. The facts always
   * carry the hour, so reaching for "in the evening hours" throws away the one
   * thing the reader came for — and it is the phrase the instruction names as
   * forbidden, which makes it the clearest case for a refusal rather than a
   * request.
   */
  // Widened 22.10.2026 after reading 417 accepted texts: "we wskazanych
  // godzinach" (no hour anywhere in the text), "w wybranych godzinach",
  // "w wyznaczonych porach" and "do godzin porannych" — twenty texts, every
  // one of them withholding the hour the facts gave. The first cut demanded
  // "w " and so missed "we " entirely.
  if (
    /w godzinach (wieczorn|porann|popo|nocn)\w*|w wyznaczonym przedziale|w godzinach szczytu|(?<!\p{L})we?\s+(wyznaczonych|określonych|podanych|wskazanych|wybranych)\s+(godzinach|porach)|do\s+godzin\s+(porann|wieczorn|popołudniow|nocn)\p{L}*/iu.test(
      whole
    )
  ) {
    return { ok: false, reason: 'mgliste określenie pory zamiast godziny' };
  }

  /*
   * An hour with no day attached is read as today's, and usually is not.
   *
   * Published on the first run of the cause layer: "O 20:00 wiatr spada poniżej
   * normy…", on a Tuesday, about Thursday. The day tabs sit directly beneath the
   * card, so an unqualified hour points the reader at the wrong one — and the
   * card exists to answer a question about timing.
   *
   * Only the body is checked. The headline names the day when it has one to
   * name, and the outlook speaks about the days collectively.
   */
  const DAY_WORD =
    /poniedział|wtor|środ|czwart|piąt|sobot|niedziel|dziś|dzisiaj|jutro/i;
  /*
   * The headline counts. It sits directly above and is read first, so a day
   * named there covers the hours below it.
   *
   * Checked against the body alone, this refused two of nineteen runs whose
   * headline opened "W poniedziałek 17 sierpnia…" and whose body then said
   * "Między 19:00 a 20:00…" — clear to any reader, and thrown away. Every
   * refusal costs an hour of stale text on the card, so a rule that fires on
   * correct writing is worse than no rule.
   */
  const dayNamed =
    DAY_WORD.test(summary.headline) || DAY_WORD.test(summary.body);
  if (/\d{1,2}:\d{2}/.test(summary.body) && !dayNamed) {
    return { ok: false, reason: 'godzina bez nazwy dnia' };
  }

  /*
   * The headline itself, when it carries an hour, names its day.
   *
   * Exempt until 22.10.2026 on the reasoning above — a headline names its day
   * when it has one. Measured over 417 accepted texts, 24 headlines gave hours
   * with no day at all, and the worst of them were the ones no reader could
   * place: "Operator może ogłosić przywołanie, bo nadwyżka spadła poniżej
   * progu 1100 MW między 19:00 a 21:00", over a body about today's
   * 19:00-22:00 and a different state. The instruction now asks for the day
   * with every hour; this is the refusal.
   */
  if (/\d{1,2}a?:\d{2}/.test(summary.headline) && !DAY_WORD.test(summary.headline)) {
    return { ok: false, reason: 'godzina w nagłówku bez nazwy dnia' };
  }

  /*
   * A weekday in the plural means a habit, not a day.
   *
   * Published once in sixty-one texts: "W środy, piątki i poniedziałek
   * 17 sierpnia margines jest wąski" — which reads as every Wednesday and every
   * Friday, while the window holds exactly one of each. The facts name days in
   * the singular; listing several in one clause is what pulls the model into the
   * distributive form.
   *
   * Anchored on the preposition on purpose. Bare "środy" and "soboty" are also
   * the genitive singular — "do środy" is correct Polish — and only "w środy"
   * is unambiguously the plural.
   */
  if (
    /\bwe?\s+(poniedziałki|wtorki|środy|czwartki|piątki|soboty|niedziele)\b/i.test(
      whole
    )
  ) {
    return { ok: false, reason: 'dzień tygodnia w liczbie mnogiej' };
  }

  /*
   * "Dodatkowy" is "extra"; the word wanted is "dodatni", positive.
   *
   * Published once in seventy-two texts: "margines jest wąski, ale dodatkowy".
   * The next run said "dodatni" and got it right, so it is a slip rather than a
   * habit — but it corrupts the one distinction this whole card rests on, and a
   * reader who knows the domain reads it as a different quantity entirely.
   *
   * Notable as the first fault in this series traced to the model rather than to
   * our own wording: the prompt says "dodatni" six times and "dodatkow" never.
   * The vocabulary here is fixed and this word has no place in it.
   */
  if (/dodatkow/i.test(whole)) {
    return { ok: false, reason: '„dodatkowy" zamiast „dodatni"' };
  }

  /*
   * Rules added 22.10.2026 from one reading of every accepted text since
   * 23.09 (417 under prompt 56). Each was measured against that log before it
   * was kept: the counts below are texts it would have refused, and every one
   * of them was read. A candidate that also refused correct writing was cut
   * down or dropped — "w całym okresie" next to "może ogłosić" hit nine texts
   * of which seven were consistent ("Poza wtorkiem w całym okresie nic…" over a
   * headline about Tuesday), so only its "w żadnym dniu" form survived.
   */

  // A forecast told as something that already happened. 72 texts, every one
  // "nadwyżka spadła poniżej progu" about today or a later day — copied from
  // our own instruction, which said "spadła" until prompt 57.
  if (/(?<!\p{L})(spadła|spadł|wypadła|wypadł)(?!\p{L})/iu.test(whole)) {
    return { ok: false, reason: 'prognoza opisana czasem przeszłym' };
  }

  // A weekday left in the nominative after "w"/"we" — "W środa 30 września"
  // (six texts) — or "w dzisiejszej dnie" (one). Errors any reader stops on.
  if (/(?<!\p{L})we?\s+(środa|sobota|niedziela)(?!\p{L})|dzisiejsz\p{L}*\s+dnie(?!\p{L})/iu.test(whole)) {
    return { ok: false, reason: 'nazwa dnia w złym przypadku' };
  }

  // "Między 19:00 a 19:00", "w godzinach 19:00 i 19:00" — a span of nothing,
  // three times in the log.
  if (/(?<!\d)(\d{1,2}a?:\d{2})\s*(?:a|i|do|-|–)\s*\1(?!\d)/iu.test(whole)) {
    return { ok: false, reason: 'zakres godzin od tej samej do tej samej' };
  }

  /*
   * Below the threshold the exemption is gone, and nothing takes its place:
   * the operator MAY declare, nobody obliges him to. "Bez możliwości
   * pominięcia", "bez pomijania tej opcji", "bezwarunkowo" all say he must —
   * ten texts in the log, the same mistake the instruction forbids as "nie
   * pozwala pominąć".
   */
  if (/bez\s+(możliwości\s+)?(jego\s+)?pomini\p{L}*|bez\s+pomijania|bezwarunkow\p{L}*/iu.test(whole)) {
    return { ok: false, reason: 'możliwość przywołania podana jak nakaz' };
  }

  for (const zdanie of whole.split(/(?<=[.!?])\s+/)) {
    /*
     * The operator's freedom credited to the reserve. "Rezerwa spadnie poniżej
     * wymaganego poziomu, więc operator zachowa pełną swobodę decyzji" (30.09):
     * a reserve that does not cover is what OPENS the possibility of a call; the
     * choice comes only from the surplus above 1100 MW. Where the sentence names
     * the surplus, "swoboda" describes it fairly and stays (two texts).
     */
    if (/swobod/iu.test(zdanie) && !/nadwyżk/iu.test(zdanie)) {
      return { ok: false, reason: 'wybór operatora bez nadwyżki nad progiem' };
    }

    /*
     * The surplus above 1100 MW given as the reason a call MAY come. It is the
     * reason one need NOT: "operator może ogłosić przywołanie, bo nadwyżka
     * trzyma się powyżej progu 1100 MW, choć rezerwa nie pokrywa…" (four texts).
     * A sentence that already says "nie musi" or "wybór" has the causality
     * right and passes.
     */
    if (
      /może\s+ogłosić/iu.test(zdanie) &&
      !/nie\s+musi|wyb[óo]r/iu.test(zdanie) &&
      (/(?<!\p{L})(bo|ponieważ|gdyż)(?!\p{L})[^.]*nadwyżk\p{L}*[^.]{0,40}(powyżej|przekracza)/iu.test(zdanie) ||
        /nadwyżk\p{L}*[^.]{0,40}(powyżej|przekracza)[^.]*(?<!\p{L})(więc|zatem|dlatego)(?!\p{L})[^.]*może\s+ogłosić/iu.test(zdanie))
    ) {
      return { ok: false, reason: 'nadwyżka nad progiem podana jako powód przywołania' };
    }
  }

  // "W żadnym dniu tego okresu przywołanie nie wchodzi w grę" over a text that
  // then says the operator may declare one (27.09). One text; a reader told
  // both cannot act on either.
  if (/w\s+żadnym\s+dniu/iu.test(whole) && /może\s+ogłosić|ma\s+wybór|nie\s+musi/iu.test(whole)) {
    return { ok: false, reason: 'tekst przeczy sam sobie: w żadnym dniu, a operator może' };
  }

  /*
   * No forecasting somebody else's decision.
   *
   * The regulation says when the operator MAY SKIP a declaration — surplus at or
   * above 1100 MW and no threat seen. Below the threshold that permission falls
   * away, and nothing takes its place: no rule obliges anyone to declare. So
   * "przywołanie powinno zostać ogłoszone" asserted something the regulation
   * never says.
   *
   * And it cannot be checked. PSE publishes no announcements through any machine
   * interface — the documented reason this app leaves the test call period alone
   * — so the card was making a prediction it could never be held to, to a reader
   * who plans shifts against it. Said eleven times in seventy-two texts before
   * the person reading them caught it.
   *
   * The instruction forbids it too, but an instruction is a request. This is the
   * refusal.
   */
  if (
    /przywołani\w*\s+(powinno|zostanie|będzie|jest spodziewan)|powinno zostać ogłoszon|zostanie ogłoszon|spodziewane jest przywołanie|operator (musi|ogłosi)\b/i.test(
      whole
    )
  ) {
    return { ok: false, reason: 'tekst przesądza decyzję operatora' };
  }

  // Officialese. "Z zachowaniem odstępstwa" was the model's own coinage, minted
  // out of a phrase the facts used to hand it; the facts no longer say it, and
  // the prompt deliberately does not name it either — naming a word to forbid it
  // is how it got copied in the first place. Readers here run the electrical side
  // of a plant, not the capacity market.
  if (/odstępstw|przepisow\w*\s+podstaw/i.test(whole)) {
    return { ok: false, reason: 'urzędowy żargon rynku mocy' };
  }

  /*
   * The Kompas signal welded to a call period.
   *
   * Measured before this gate existed: "Kompas zaleca oszczędzanie, więc
   * operator szykuje przywołanie" passed every rule — only a PREDICTION of the
   * operator's decision was caught, never the causal weld itself. The
   * instruction forbids the join, and the history of this card is unambiguous
   * about what instructions alone are worth: the model does it anyway, and a
   * reader is told that PSE's savings appeal announces a call period, which is
   * false — the two are independent signals from the same operator.
   *
   * Narrow on purpose. Both words in ONE sentence plus a causal connector; a
   * sentence that merely mentions both ("to osobny sygnał od przywołania") is
   * legitimate and passes. "Zapowiada" only counts unnegated — "nic nie
   * zapowiada przywołania" is the calm state's own phrasing and may share a
   * sentence with the Kompas clause in DALEJ.
   */
  for (const zdanie of whole.split(/(?<=[.!?])\s+/)) {
    if (!/kompas/i.test(zdanie) || !/przywoła\p{L}*/iu.test(zdanie)) continue;
    if (
      /\b(więc|dlatego|zatem|co oznacza|oznacza to|w związku z tym|szykuje|zwiastuje)\b/iu.test(zdanie) ||
      /(?<!\bnie\s)\bzapowiada\b/iu.test(zdanie)
    ) {
      return { ok: false, reason: 'Kompas zespawany z przywołaniem' };
    }
  }

  /*
   * One span stretched over several days.
   *
   * Published on 16 August: "we wtorek 18, w czwartek 20 i w piątek 21 rezerwa
   * spada poniżej wymaganego poziomu między 19:00 a 22:00" — while the three
   * days ran 20:00-22:00, 19:00-22:00 and 19:00-21:00. The envelope is true of
   * the set and false of every member but one; on Tuesday nothing happens at
   * 19:00, and an hour is not a rounding error to anyone deciding whether to be
   * on shift.
   *
   * Aimed at ONE shape, after the first cut proved far too eager. That version
   * counted every day name in the sentence and demanded a time apiece, which is
   * wrong twice over: the days in the closing "w pozostałych dniach" clause
   * carry no claim and need no hour, and the time pattern missed both "od 20:00
   * do 21:00" and bare hours in a list. Measured over a day of runs, it refused
   * eight texts of which five said nothing false, and cost three runs outright.
   *
   * What remains is the shape that cannot be true: a LIST of days joined by
   * nothing but commas and conjunctions, followed by a SINGLE range, with no
   * other clock time in the sentence. "We wtorek, czwartek i piątek między 19:00
   * a 22:00" claims one span of three days that ran 20:00-22:00, 19:00-21:00 and
   * 19:00-22:00.
   *
   * A day given its own range stays — "w poniedziałek między 17:00 a 22:00 oraz
   * we wtorek między 20:00 a 22:00" is precise and useful. So does a range that
   * belongs to one day while others are merely named: "w piątek między 20:00
   * a 21:00 …, natomiast w poniedziałek, wtorek i środę nic nie zapowiada".
   *
   * Checked against the whole log: three texts refused, every one of them
   * stating a span for days that did not share it.
   */
  const DZIEN =
    // \p{L}, never \w: \w is ASCII, so "środę", "sobotę" and "niedzielę" ended
    // the match at their last letter and "w środę i piątek między 18:00 a 20:00"
    // passed while "we wtorek i piątek…" was refused (found 22.10.2026).
    '(?:poniedział\\p{L}*|wtor\\p{L}*|środ\\p{L}*|czwart\\p{L}*|piąt\\p{L}*|sobot\\p{L}*|niedziel\\p{L}*|dziś|dzisiaj|jutro)';
  // The date may ride along with the day name in either form the model reaches
  // for, and must not break the list apart.
  const DATA = '(?:\\s+\\d{1,2}\\s+\\p{L}+|\\s+\\d{4}-\\d{2}-\\d{2})?';
  // Nothing on the clock may stand between the list and the range. That is what
  // separates a shared span from days being told apart: "odpowiednio o 18:00,
  // 20:00 oraz między 19:00 a 22:00" gives each day its own time and the gap
  // shows it. Counting clock times across the whole sentence was the first
  // attempt at this and was strictly worse — it also let a genuine shared span
  // through whenever some other day's hour appeared later in the sentence.
  //
  // Nor may another day. Once \\p{L} let "środę" into the list, "W poniedziałek,
  // środę i czwartek nic nie zapowiada przywołania, a we wtorek między 19:00
  // a 20:00…" matched — the range belongs to the Tuesday named after the list,
  // and the sentence is right (22.10.2026, found by replaying the log).
  const ODSTEP = `(?:(?!\\d{1,2}:\\d{2}|(?<!\\p{L})${DZIEN})[^.]){0,60}?`;
  const wspolnyZakres = new RegExp(
    `${DZIEN}${DATA}(?:\\s*(?:,|i|oraz)\\s*(?:we\\s+|w\\s+)?${DZIEN}${DATA})+` +
      `${ODSTEP}(?:między|od)\\s+\\d{1,2}:\\d{2}\\s+(?:a|do)\\s+\\d{1,2}:\\d{2}`,
    'iu'
  );

  for (const pole of [summary.headline, summary.body, summary.outlook]) {
    for (const zdanie of pole.split(/(?<=[.!?])\s+/)) {
      // "W środę i piątek … odpowiednio między 07:00 a 08:00 oraz między 17:00
      // a 21:00" pairs each day with its own range; "odpowiednio" says so.
      if (/odpowiednio/iu.test(zdanie)) continue;
      if (wspolnyZakres.test(zdanie)) {
        return { ok: false, reason: 'jeden zakres godzin rozciągnięty na kilka dni' };
      }
    }
  }

  const STOPIEN = 'wyraźnie|znacznie|istotnie|mocno|gwałtownie|drastycznie|zdecydowanie';
  // Tied to the comparison itself, not merely to a sentence that mentions a
  // norm somewhere. The first cut allowed 40 characters of anything in between
  // and refused "rezerwa mocno spadnie przez ubytki i PV poniżej normy" twice in
  // one morning — there the adverb grades the reserve, whose megawatts the facts
  // do state, and only the trailing "normy" pulled it in. Two runs lost to that,
  // and with no retry a lost run means an hour of a stale card.
  const stopniowanie = new RegExp(
    `\\b(${STOPIEN})\\b\\s+\\w*\\s*(poniżej|powyżej|przewyższa|przekracza|odbiega)\\s+\\w*\\s*norm|` +
      `norm\\w*\\s+\\w{0,12}\\s*\\b(${STOPIEN})\\b|` +
      `\\b(${STOPIEN})\\b[^.]{0,15}(pogarsza|poprawia)`,
    'i'
  );
  if (stopniowanie.test(whole)) {
    return { ok: false, reason: 'stopniuje to, czego fakty nie stopniują' };
  }

  // A calque of "thin margin"; in Polish a margin is narrow, never thin. It
  // came from my own wording of the facts and was copied three runs running.
  if (/cienk\w*\s+(margines|marginesem|marginesu)/i.test(whole)) {
    return { ok: false, reason: 'kalka „cienki margines" zamiast „wąski"' };
  }

  /*
   * "The window stays open" reached a published summary. It came from my own
   * wording of the facts, shortened by the model until the only clause
   * explaining what the window was had fallen away — and the person who had to
   * ask what it meant knows this domain professionally.
   *
   * The facts now say it plainly instead, and this refuses the metaphor if it
   * comes back.
   */
  if (/\bokn[oaie]\w*\b/i.test(whole)) {
    return { ok: false, reason: 'tekst używa metafory okna zamiast wprost' };
  }

  // Loosened settings have twice produced Polish stripped of its diacritics, once
  // with an invented escape — a Hungarian ű where ż belonged. A passage this long
  // that contains not one of them was not written in Polish so much as near it.
  if (!/[ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(whole)) {
    return { ok: false, reason: 'tekst bez polskich znaków' };
  }

  /*
   * One published run said the reserve "covers the required value, although the
   * margin is negative" — two descriptions of the same fact, asserted against
   * each other. A negative margin IS the reserve failing to cover; there is no
   * state in which both halves hold.
   *
   * The instruction forbids it, but an instruction is a request. This is the
   * refusal: within a single sentence, a claim of coverage alongside the word
   * "negative" is the inversion, whatever the surrounding facts happen to be.
   */
  for (const sentence of whole.split(/(?<=[.!?])\s+/)) {
    if (!/ujemn/i.test(sentence)) continue;

    // Negated coverage is the correct pairing, not the contradiction: "the
    // margin is negative, so the reserve does NOT cover what is required" says
    // one thing twice, which is exactly what the instruction asks for. Checking
    // for the words alone rejected that sentence — and the instruction demands
    // it — so every run was refused and the text sat frozen.
    const affirmative = sentence.replace(
      /\bnie\s+(pokrywa|pokryje|pokrywaj\w*|pokryw\w*)/gi,
      ''
    );

    if (/\b(pokrywa|pokryje|pokrywaj)\w*/i.test(affirmative)) {
      return { ok: false, reason: 'zdanie przeczy samo sobie o pokryciu' };
    }
  }

  for (const hour of whole.match(HOUR_PATTERN) ?? []) {
    if (!allowedHours.has(hour)) {
      return { ok: false, reason: `godzina ${hour} spoza faktów` };
    }
  }

  /*
   * Day names are stripped before the digit ban, for the same reason the 1100 MW
   * threshold is: we hand them to the model ourselves.
   *
   * The window reaches over a weekend, so a day beyond this week is named with
   * its date — "poniedziałek 17 sierpnia" — and the instruction insists on
   * copying that verbatim rather than shortening it. Without this the run
   * refused every answer for containing the very digits it had just demanded,
   * and the card sat frozen with a warning: exactly the deadlock the 1100 MW
   * exception was written to end.
   *
   * Only the exact phrases the facts carried are cleared, so a figure the model
   * invented still has nothing to hide behind.
   */
  /*
   * Only the DATE part of each day name is cleared, and case is ignored.
   *
   * Stripping the whole name matched "w poniedziałek 17 sierpnia" and missed
   * "Poniedziałek 17 sierpnia" at the head of a sentence, and "poniedziałku
   * 17 sierpnia" in the genitive — both ordinary Polish, both then refused for
   * the digit WE told the model to write. Three runs in fourteen went in the bin
   * that way, each leaving the card an hour stale.
   *
   * The weekday inflects; "17 sierpnia" does not, and it is the only part
   * carrying a digit. So that is what gets cleared.
   */
  const daty = allowedDayNames
    .map((name) => /\d{1,2}\s+\p{L}+/u.exec(name)?.[0])
    .filter((fragment): fragment is string => Boolean(fragment));

  /*
   * The weekday must match the date it is glued to.
   *
   * Measured over 53 accepted texts: EIGHT of them named one — "w środę
   * 20 sierpnia" when 20 August is a Thursday and the facts said so. The model
   * takes the date from one line and the weekday from another, and every earlier
   * rule waved it through: the date fragment is allowed, the day name is
   * present, and nothing compared the two.
   *
   * That is a mistake about WHEN, which is the only thing this card is opened
   * for. Someone deciding whether to be on shift is being sent on the wrong day.
   *
   * Checked against our own day names rather than against a calendar: the facts
   * already carry the correct pairing for every visible day, so no year has to be
   * guessed and no month table has to be kept.
   */
  // Matched on the stem, never on a fixed number of characters: “środa” and
  // “środę” differ at the fifth, so a five-letter comparison called every
  // correct Wednesday a mismatch. Caught by measuring against the log rather
  // than by reading the code.
  const RDZENIE = ['poniedział', 'wtor', 'środ', 'czwart', 'piąt', 'sobot', 'niedziel'];
  const ktoryDzien = (nazwa: string) =>
    RDZENIE.findIndex((rdzen) => nazwa.toLowerCase().includes(rdzen));
  for (const match of whole.matchAll(
    // A lookbehind, not \b: in JavaScript \b is defined through \w, which is
    // ASCII only, so there is no boundary between a space and a Polish letter.
    // Every “w środę 20 sierpnia” slipped through the first cut of this rule while
    // the pairs beginning with an ASCII letter were caught — the same trap that
    // hid a grading rule five days ago.
    /(?<!\p{L})(poniedział\p{L}*|wtor\p{L}*|środ\p{L}*|czwart\p{L}*|piąt\p{L}*|sobot\p{L}*|niedziel\p{L}*)\s+(\d{1,2}\s+\p{L}+)/giu
  )) {
    const [, dzien, data] = match;
    const nasza = allowedDayNames.find((name) =>
      new RegExp(`\\b${data.replace(/\s+/g, '\\s+')}\\b`, 'i').test(name)
    );
    const wedlugNas = nasza ? ktoryDzien(nasza) : -1;
    if (wedlugNas !== -1 && wedlugNas !== ktoryDzien(dzien)) {
      return { ok: false, reason: 'dzień tygodnia nie zgadza się z datą' };
    }
  }

  /*
   * The eight-hour window, said backwards.
   *
   * Elapsed time is what CLOSES this window, so "ogłoszenie może jeszcze
   * nadejść, ponieważ upłynęło wystarczająco dużo czasu" states the opposite of
   * the fact it came from, and "upłynęło mniej czasu niż wymagane wyprzedzenie"
   * has no reference point at all. Measured over the log: eleven of the
   * twenty-four texts carrying this sentence did one or the other.
   *
   * The facts now state a plain quantity rather than a comparative, which is the
   * material half of the fix; this is the backstop.
   */
  for (const zdanie of whole.split(/(?<=[.!?])\s+/)) {
    if (!/nadejść|za późno/i.test(zdanie)) continue;
    if (/\b(upłynęł\p{L}*|minęł\p{L}*)\b/giu.test(zdanie)) {
      return { ok: false, reason: 'okno ośmiu godzin opisane odwrotnie' };
    }
  }

  /*
   * Two checks that need the facts per day, not just the words: which day
   * carries a Kompas flag, and at what level.
   */
  if (days.length > 0) {
    const zdania = whole.split(/(?<=[.!?])\s+/);

    /*
     * "Za późno" about hours still well ahead.
     *
     * Five texts in the log of 23.09-15.10, e.g. 28.09 11:15: "W środę prognoza
     * jeszcze się ustala. Na ogłoszenie jest już za późno." — Wednesday's 07:00
     * was forty-four hours off. Told it is too late, the reader stops watching
     * a day that is still open. The facts carry, per range, whether it can
     * still be announced, so the phrase stands only next to a day that has a
     * range past that point — or, in a sentence naming no day, when some day
     * does. Skipped when the caller passed no ranges.
     */
    const poTerminie = (day: (typeof days)[number]) =>
      (day.ranges ?? []).some((range) => !range.announceable);
    if (days.some((day) => day.ranges !== undefined)) {
      for (const zdanie of zdania) {
        if (!/za\s+późno/iu.test(zdanie)) continue;
        const nazwane = days.filter((day) => names(zdanie, day));
        const prawda = nazwane.length > 0 ? nazwane.some(poTerminie) : days.some(poTerminie);
        if (!prawda) {
          return { ok: false, reason: '„za późno”, choć termin ogłoszenia jeszcze nie minął' };
        }
      }
    }

    /*
     * The reverse: a possibility that has already lapsed.
     *
     * "Dziś między 13:00 a 14:00 operator może ogłosić przywołanie" at 09:31,
     * four and a half hours past the last moment for it (23.12.2026). The facts
     * no longer hand this over; this is the backstop. A sentence passes when
     * any day it names is still open — and, naming one day with hours, when one
     * of those hours is. "Nie może już ogłosić" is the correct statement.
     */
    const otwarte = (day: (typeof days)[number]) =>
      (day.ranges ?? []).filter((range) => range.announceable);
    if (days.some((day) => day.ranges !== undefined)) {
      for (const zdanie of zdania) {
        if (
          !/(?<!(?<!\p{L})nie\s+)może\s+(\p{L}+\s+){0,2}(ogłosić|nadejść)|(?<!\p{L})(nie\s+musi|ma\s+wybór)(?!\p{L})/iu.test(
            zdanie
          )
        ) {
          continue;
        }
        const nazwane = days.filter((day) => names(zdanie, day));
        const brane = nazwane.length > 0 ? nazwane : days;
        // The start of each span: "między 13:00 a 17:00" is about 13:00, and
        // 17:00 may well be where the open hours begin.
        const poczatki = [
          ...zdanie.matchAll(/(?<!(?:\sa|\sdo)\s|[-–]\s?)(?<!\d)(\d{2}a?:\d{2})/giu),
        ].map((match) => match[1]);
        const mozliwe = brane.some((day) =>
          otwarte(day).some(
            (range) =>
              nazwane.length !== 1 ||
              poczatki.length === 0 ||
              poczatki.some((hour) => range.from <= hour && hour < range.to)
          )
        );
        if (!mozliwe) {
          return { ok: false, reason: '„może ogłosić”, choć na te godziny jest już za późno' };
        }
      }

      /*
       * A headline that leaves the deficit out.
       *
       * It is the one line a collapsed card shows. "Dziś margines rośnie
       * powyżej typowego zakresu" stood there on a day with a deficit
       * (23.12.2026), and "w pozostałych godzinach nic nie zapowiada
       * przywołania" does not count as saying it.
       */
      if (
        days.some((day) => (day.ranges ?? []).length > 0) &&
        !/przywoł|pokry|wymagan|nadwyżk|niedob|ujemn/iu.test(
          summary.headline.replace(/nic\s+nie\s+zapowiada\s+przywołania/giu, '')
        )
      ) {
        return { ok: false, reason: 'nagłówek pomija niedobór rezerwy' };
      }
    }

    /*
     * A Kompas flag named against the wrong day.
     *
     * Published 22.09 at 21:01: "Kompas Energetyczny PSE zaleca oszczędzanie
     * we wtorek między 19:00 a 20:00" — on Tuesday evening, an hour after that
     * slot had passed, about a flag the facts carried for Wednesday. Every rule
     * passed it: the hours were in the facts and a day was named. A sentence
     * about the Kompas that names days must name at least one that carries it.
     */
    const zKompasem = days.filter((day) => day.compass.length > 0);
    for (const zdanie of zdania) {
      if (!/kompas/i.test(zdanie) || daysNamedIn(zdanie).length === 0) continue;
      if (!zKompasem.some((day) => names(zdanie, day))) {
        return { ok: false, reason: 'Kompas przy dniu, którego nie dotyczy' };
      }
      /*
       * "Wymaga" is the third level's word; the second only recommends. One of
       * twelve Kompas sentences in the 72-hour log said "wymaga zalecanego
       * oszczędzania", which tells a plant manager he must do what he was
       * asked to consider.
       */
      if (
        /(?<!\p{L})wymaga(?!\p{L})/iu.test(zdanie) &&
        !zKompasem.some((day) => day.compass.some((range) => range.level === 3))
      ) {
        return { ok: false, reason: 'Kompas „wymaga”, choć tylko zaleca' };
      }
    }
  }

  const withoutHours = daty
    .reduce(
      (text, fragment) =>
        text.replace(new RegExp(fragment.replace(/\s+/g, '\\s+'), 'gi'), ''),
      whole
    )
    .replace(/\b1100\s*MW\b/gi, '')
    .replace(HOUR_PATTERN, '');
  if (/\d/.test(withoutHours)) {
    return { ok: false, reason: 'tekst zawiera liczbę spoza godzin' };
  }

  return { ok: true };
}

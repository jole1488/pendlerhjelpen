# Pendlerhjelpen

En nettapp for pendlere. Den følger hele reisen, buss og tog, med sanntid, spor og avvik fra Entur og vær fra Meteorologisk institutt. Rute og valg lagres bare i nettleseren på telefonen. Appen har ingen innlogging og ingen server.

## Hva appen gjør

- **Oppsett i fire steg:** hvor du starter, hvor du skal, når og hvilke dager du reiser, og om du vil ha varsler.
- **Nå:** hvor lenge til bussen eller toget går, med status (i rute, forsinket eller innstilt). Under vises været der du er og der du kommer frem, hele reisen som en tidslinje med spor og byttetid, avviksmeldinger og senere avganger. Siden oppdateres hvert minutt.
- **I morgen:** kveldssjekk av reisen din neste dag. Den viser meldte avvik, været om morgenen og hjemreisen, og du kan velge «Jobber hjemme» eller «Reiser tidlig».
- **Varsler:** innstillingene lagres, men push-varsler er ikke slått på ennå. Det krever en liten server.
- **Rute:** her kan du se og endre ruten.

## Filer

| Fil | Hva den gjør |
|---|---|
| `index.html` | Hele appen |
| `manifest.webmanifest` | Navn og ikon når appen legges på Hjem-skjermen |
| `sw.js` | Gjør at appen åpner raskt. Data hentes alltid ferskt |
| `icon-192.png`, `icon-512.png`, `apple-touch-icon.png` | App-ikoner |

## Publisere

**Netlify, manuelt:** dra zip-filen inn på app.netlify.com/drop, og lag en gratis konto så siden blir liggende.

**Netlify fra GitHub (oppdateres automatisk):** legg filene i et GitHub-repo. Velg så «Add new project» › «Import an existing project» på Netlify og velg repoet. Det er ikke noe byggesteg, så feltene kan stå tomme. Hver endring i repoet blir publisert automatisk.

**GitHub Pages:** i repoet, gå til Settings › Pages og velg «Deploy from a branch», `main` og `/ (root)`.

## Første test

Åpne adressen på telefonen og søk etter et stopp. Får du treff, fungerer kontakten med Entur. Står det «Fikk ikke kontakt med Entur», blokkerer sannsynligvis Entur kall direkte fra nettlesere (CORS), og da trengs en liten mellomserver. Vises det ikke vær på Nå-siden, gjelder det samme for Meteorologisk institutt. Resten av appen virker uansett.

## Navn mot Entur

Appen oppgir navnet `jo-pendlerhjelpen` til Entur (`const CLIENT` i `index.html`). Entur krever at alle som bruker API-et deres, identifiserer seg.

## Kilder

Sanntid og avvik fra Entur (NLOD). Værdata fra Meteorologisk institutt (CC BY 4.0).

## Varsler

Push-varsler sendes av Netlify-funksjoner i `netlify/functions`:

- `push-api.mjs` (`/api/push/key`, `subscribe`, `unsubscribe`, `test`) tar imot og lagrer abonnementer i Netlify Blobs.
- `push-cron.mjs` kjører hvert minutt, sjekker Entur rundt reisetidene og sender varsler. Planlagte funksjoner kjører bare på den publiserte siden, ikke i forhåndsvisninger.
- Logikken for hva som sendes ligger i `netlify/lib/core.mjs`.

Krever miljøvariablene `VAPID_PUBLIC_KEY` og `VAPID_PRIVATE_KEY` i Netlify. Varsler virker bare når appen er lagt på Hjem-skjermen.

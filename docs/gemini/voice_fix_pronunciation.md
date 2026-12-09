# Re-record: place-name pronunciation (for Gemini)

The arrival lines mispronounce local place names. Re-record only the files below. Keep everything else from voice_lines_v2.md (voice Kore as Echo, radio filter, -14 LUFS, 24 kHz mono MP3).

- Do NOT change the subtitle text in assets/voice/manifest.json. Only replace the mp3 and update `dur`.
- Feed the TTS the "TTS input" text (respelled), not the subtitle text.
- Style prompt for every line: "Friendly female mission operator on a radio. Say the place names the way locals say them, clearly and a little slower than the rest of the sentence."
- Listen back to each take. If a name still sounds wrong, try another respelling or split the name with a short pause, and keep the best take.

| File | Subtitle (unchanged) | TTS input | How the name should sound |
|---|---|---|---|
| arrive_seoul-gwanghwamun_0.mp3 | Welcome to Seoul, Gwanghwamun. Take a short drive. | Welcome to Seoul... Gwahng-hwah-moon. Take a short drive. | Seoul = one syllable "sohl" (rhymes with "soul"), not "see-ool". Gwanghwamun = 광화문, three even syllables GWAHNG-hwah-MOON, no English "wang". |
| arrive_busan-haeundae_0.mp3 | Welcome to Busan, Haeundae. Take a short drive. | Welcome to Boo-sahn... Heh-oon-deh. Take a short drive. | Busan = 부산 BOO-sahn. Haeundae = 해운대 heh-OON-deh. |
| arrive_shanghai-bund_0.mp3 | Welcome to Shanghai, the Bund. Take a short drive. | Welcome to Shanghai, the Bund. Take a short drive. | Bund rhymes with "fund". |
| arrive_cairo-giza_0.mp3 | Welcome to Cairo, Giza. Take a short drive. | Welcome to Kai-roh, Gee-zah. Take a short drive. | Giza = GEE-zah (hard G). |
| arrive_rio-copacabana_0.mp3 | Welcome to Rio de Janeiro. Take a short drive. | Welcome to Ree-oh deh zha-NAY-roh. Take a short drive. | Portuguese "zh", not "j". |

After re-recording, check the Korean cities first in the game (Seoul, Busan). Those are the ones the player hears first.

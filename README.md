# Pick a Stick

Tactile, offline bamboo cylinder draw tool powered by the browser's Web Crypto API (`crypto.getRandomValues`) with unbiased rejection sampling.

## Key Features
- **One-by-One Draw With or Without Replacement**: Set drawn sticks aside automatically for classroom roll calls and raffles, or put sticks back after every draw.
- **Text Lists & Instant `1..N` Numbered Sticks**: Paste names, Q&A topics, or prizes (up to 2,000 sticks), or switch to `1..N` numbered sticks for zero-typing seat-number draws.
- **Undo Last Draw & Instant Refill**: Return an accidentally drawn stick to the cylinder in one tap, or refill the entire cylinder when finished.
- **Clean Export & Privacy**: Copy the drawn sequence in plain numbered text or download UTF-8 BOM CSV with spreadsheet formula-injection protection. Custom stick lists stay strictly in tab memory.
- **18 Languages & Portable Offline HTML**: Complete localization (including RTL Arabic) and self-contained single-file HTML download.

## Verification
```bash
node tools/prepare-preview.mjs
node --test tools/verify.mjs tools/stick.test.mjs
node tools/state-test.mjs
```

## License
MIT © 2026 TaiOne

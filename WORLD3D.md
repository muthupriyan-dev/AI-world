# 3D world upgrade

## Status
| Feature | State |
|---|---|
| Nature, houses, village, hill town | Done |
| Citizens: animation and outfit/hair/skin variety | Partial: no facial or hugging animations, no tools in hand |
| Pathfinding around houses, trees, lake | Partial: citizens can overlap; no door animation |
| Daily routine, job animations, conversations | Done |
| Farm animals and wildlife | Visual only; they do not affect the simulation |
| Rain and lightning | Visual only; no sound |
| House interior | Houses only; no school or hospital |
| Birthdays, New Year, Pongal | Done; no weddings |
| Automatic quality on slow phones | Done; not measured on a real device |

## Saving the world
Set `DATABASE_URL` (PostgreSQL) in the host environment. Never commit it.

## Credits
- Quaternius packs: nature, characters, animation library, medieval village, creatures, farm animals.
  Check each pack's licence file or page.
- "Calcata" by LZ-Creation (CGTrader), simplified. Check the CGTrader licence before keeping the repo public.

## Tests
    for t in test_*.py; do python -m unittest ${t%.py}; done
    node test_characters.js

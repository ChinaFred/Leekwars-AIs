"""Fiche 191 : traits des ennemis aux 7 tours de type 1 de la 177 (part sur nos cases, PV, dernier poireau), lus dans les paires.
python3 -I type1.py pairs2.jsonl"""
import json, sys
TURNS = [('55487848', 6, 'Kassbi'), ('55452514', 2, 'GrosPoivreau'), ('55451727', 3, 'GrosPoivreau'), ('55451518', 10, 'GrosPoivreau'),
         ('55489073', 2, 'GrosPoivreau'), ('55528838', 5, 'GrosPoivreau'), ('55452064', 7, 'GrosPoivreau')]
P = [json.loads(l) for l in open(sys.argv[1])]
for fight, rnd, name in TURNS:
    rows = [p for p in P if p['fight'] == fight and p['round'] == rnd and p['name'] == name]
    print(f'{fight} T{rnd} {name} : version {rows[0]["v"] if rows else "?"}')
    for p in rows:
        print(f'   #{p["e"]:<3d} {"invocation" if p["esummon"] else "poireau":10s} PV {p["life"]:5d}  part moi {p["self"]:6.1f} alliés {p["mates"]:6.1f} '
              f'bulbes {p["bulbs"]:6.1f} = {p["self"] + p["mates"] + p["bulbs"]:7.1f}  poireaux ennemis vivants {p["n_leeks"]}  tué à mon tour {p["killed_now"]}')

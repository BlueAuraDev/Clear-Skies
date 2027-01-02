"""Offline build from ABS ASGS Edition 4 allocation files (not postcode/address lookups).
Usage: python scripts/build-au-postcodes.py MB_2026_AUST.xlsx POA_2026_AUST.xlsx
Requires openpyxl, used only at build/update time.
"""
import collections, hashlib, json, pathlib, re, sys
from openpyxl import load_workbook

ROOT = "https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs/edition-4-july-2026-june-2031/access-and-downloads/allocation-files"
OUT = pathlib.Path(__file__).resolve().parents[1] / "shared" / "au-postal-areas.json"
STATE = {"1":"NSW","2":"VIC","3":"QLD","4":"SA","5":"WA","6":"TAS","7":"NT","8":"ACT","9":"OT"}
CROSS = {"0872":{"NT","SA","WA"}, "2406":{"NSW","QLD"}, "2540":{"NSW","OT"}, "2611":{"NSW","ACT"}, "2618":{"NSW","ACT"}, "2620":{"NSW","ACT"}, "3644":{"VIC","NSW"}, "3691":{"VIC","NSW"}, "3707":{"VIC","NSW"}, "4375":{"QLD","NSW"}, "4377":{"QLD","NSW"}, "4380":{"QLD","NSW"}, "4383":{"QLD","NSW"}, "4385":{"QLD","NSW"}, "4825":{"QLD","NT"}}

def rows(file,sheet,required):
    w=load_workbook(file,read_only=True,data_only=True)
    assert w.sheetnames == [sheet], w.sheetnames
    records=w[sheet].values
    columns=next(records)
    indexes=[columns.index(col) for col in required]
    for record in records:
        yield tuple(str(record[i]) for i in indexes)
    w.close()

def main(mb_file,poa_file):
    states={}
    for code,state in rows(mb_file,"MB_2026_AUST",["MB_CODE_2026","STATE_CODE_2026"]):
        assert code not in states,code
        states[code]=state
    poas=collections.defaultdict(set)
    matched=set()
    for code,poa in rows(poa_file,"POA_2026_AUST_MAIN",["MB_CODE_2026","POA_CODE_2026"]):
        assert code in states and code not in matched,code
        matched.add(code)
        if poa in ("9797","9494","ZZZZ"):continue
        assert re.fullmatch(r"\d{4}",poa),poa
        assert states[code] in STATE,(code,poa,states[code])
        poas[poa].add(STATE[states[code]])
    assert len(matched)==len(states)==374917
    assert len(poas)==2642,len(poas)
    assert {k:v for k,v in poas.items() if len(v)>1}==CROSS
    grouped=collections.defaultdict(list)
    for code,v in sorted(poas.items()):
        grouped[",".join(sorted(v))].append(code)
    result={
      "edition":"ASGS Edition 4 (2026)",
      "attribution":"Based on Australian Bureau of Statistics data, CC BY 4.0.",
      "source":ROOT, "license":"https://www.abs.gov.au/website-privacy-copyright-and-disclaimer",
      "method":"Joined 2026 mesh-block to state and 2026 mesh-block to Postal Area allocations; retains all candidate states; excludes non-spatial balancing codes.",
      "sha256":{"MB_2026_AUST.xlsx":hashlib.file_digest(open(mb_file,"rb"),"sha256").hexdigest(),"POA_2026_AUST.xlsx":hashlib.file_digest(open(poa_file,"rb"),"sha256").hexdigest()},
      "groups":{k:" ".join(v) for k,v in sorted(grouped.items())}
    }
    OUT.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
    print(f"{len(poas)} postal areas, {len(CROSS)} ambiguous, {OUT.stat().st_size} bytes")
if __name__=="__main__":
    main(*sys.argv[1:])

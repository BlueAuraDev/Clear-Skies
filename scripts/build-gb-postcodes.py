"""Offline Code-Point Open / ONS region join. No runtime postcode queries.
Usage: python scripts/build-gb-postcodes.py codepo_gb.zip lad-region.json
Download sources linked in the generated file and README.
"""
import csv, collections, hashlib, io, json, pathlib, re, sys, zipfile
OUT=pathlib.Path(__file__).resolve().parents[1]/"shared"/"gb-postcode-districts.json"
REGION={"E12000001":"NE","E12000002":"NW","E12000003":"YH","E12000004":"EM","E12000005":"WM","E12000006":"EE","E12000007":"LON","E12000008":"SE","E12000009":"SW"}
SOURCE="https://api.os.uk/downloads/v1/products/CodePointOpen/downloads"
LOOKUP="https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/LAD25_RGN25_EN_LU_v2/FeatureServer/0"
DATE="November 2026 (Code-Point Open); April 2025 (ONS region lookup V2)"
ATTR=["Contains OS data © Crown copyright and database right 2026.","Contains Royal Mail data © Royal Mail copyright and database right 2026.","Contains National Statistics data © Crown copyright and database right 2026.","Source: Office for National Statistics licensed under the Open Government Licence v3.0."]
def main(postcodes,lookup):
    resource=json.load(open(lookup))
    assert not resource.get("exceededTransferLimit") and not resource.get("error")
    lut={f["attributes"]["LAD25CD"]:REGION[f["attributes"]["RGN25CD"]] for f in resource["features"]}
    assert len(lut)==296 and set(lut.values())==set(REGION.values())
    districts=collections.defaultdict(set);unknown=set();counts=collections.Counter()
    with zipfile.ZipFile(postcodes) as z:
        assert z.read("Doc/Code-Point_Open_Column_Headers.csv").decode().splitlines()[0]=="PC,PQ,EA,NO,CY,RH,LH,CC,DC,WC"
        licence=z.read("Doc/licence.txt").decode("cp1252")
        assert all(x in licence for x in ("Royal Mail copyright","National Statistics data","2026"))
        files=[f for f in z.namelist() if f.startswith("Data/CSV/") and f.endswith(".csv")]
        assert len(files)==120
        for file in files:
            for row in csv.reader(io.TextIOWrapper(z.open(file),encoding="utf8")):
                assert len(row)==10
                pc,pqi,ea,no,cy,rh,lh,cc,dc,wc=row
                district=pc.replace(" ","")[:-3]
                assert re.fullmatch(r"[A-Z]{1,2}\d[A-Z\d]?",district),district
                assert not district.startswith("BT")
                counts["units"]+=1
                if cy=="E92000001":region=lut.get(dc)
                else:region={"S92000003":"SCT","W92000004":"WLS"}.get(cy)
                if not region or pqi=="90":
                    counts["unmappedUnits"]+=1;unknown.add(district);continue
                districts[district].add(region)
    assert counts["units"]>1_700_000
    # Exclude entire postcode districts with unknown units: the compact grouping
    # never implies a definitive region from an incomplete correspondence.
    listed={k:v for k,v in districts.items() if k not in unknown}
    assert len(listed)>1000
    assert listed["SW2"]=={"LON"} and listed["AB10"]=={"SCT"}
    grouped=collections.defaultdict(list)
    for key,candidates in sorted(listed.items()):grouped[",".join(sorted(candidates))].append(key)
    result={"edition":DATE,"attribution":ATTR,"source":SOURCE,"regionLookup":LOOKUP,"license":"https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/","method":"Grouped live Code-Point Open postcode units by outward district; joined English administrative district codes to ONS regions; retained every region candidate, omitted districts with any unmapped unit and excluded Northern Ireland by source scope.","sha256":{"codepo_gb.zip":hashlib.file_digest(open(postcodes,"rb"),"sha256").hexdigest(),"lad-region.json":hashlib.file_digest(open(lookup,"rb"),"sha256").hexdigest()},"units":counts["units"],"unmappedUnits":counts["unmappedUnits"],"excludedDistricts":len(unknown),"districts":len(listed),"ambiguous":sum(len(x)>1 for x in listed.values()),"groups":{k:" ".join(v) for k,v in sorted(grouped.items())}}
    OUT.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
    print({k:result[k] for k in ("units","unmappedUnits","excludedDistricts","districts","ambiguous")})
if __name__=="__main__": main(*sys.argv[1:])

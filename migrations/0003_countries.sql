ALTER TABLE organisations ADD COLUMN country TEXT NOT NULL DEFAULT 'GB';
ALTER TABLE events ADD COLUMN country TEXT NOT NULL DEFAULT 'GB';
ALTER TABLE sources RENAME TO previous_sources;
CREATE TABLE sources (id TEXT NOT NULL,url TEXT NOT NULL,data TEXT NOT NULL,country TEXT NOT NULL,PRIMARY KEY(id,country));
INSERT INTO sources SELECT id,url,data,'GB' FROM previous_sources;
DROP TABLE previous_sources;
UPDATE events SET organisation='GB:'||organisation,data=json_set(data,'$.country','GB','$.org','GB:'||organisation) WHERE organisation NOT IN ('octopus','barclays','hsbc','lloyds','monzo','natwest','govuk','boots','bt','ee','vodafone','asda','co-op','marks-spencer','sainsburys','tesco','amazon','cox-cox','john-lewis','next') AND instr(organisation,':')=0;
UPDATE corrections SET organisation='GB:'||organisation WHERE organisation NOT IN ('octopus','barclays','hsbc','lloyds','monzo','natwest','govuk','boots','bt','ee','vodafone','asda','co-op','marks-spencer','sainsburys','tesco','amazon','cox-cox','john-lewis','next') AND instr(organisation,':')=0;
UPDATE organisations SET id='GB:'||id WHERE id NOT IN ('octopus','barclays','hsbc','lloyds','monzo','natwest','govuk','boots','bt','ee','vodafone','asda','co-op','marks-spencer','sainsburys','tesco','amazon','cox-cox','john-lewis','next') AND instr(id,':')=0;

UPDATE events SET data=json_set(data,'$.country',country) WHERE json_extract(data,'$.country') IS NULL;

#!/usr/bin/env python3
"""Pretvara izvoz podataka s Transfermarkta (tm_players.json) u retke za igraci.txt (stdout)."""
import json, re, sys, unicodedata
src, existing = sys.argv[1], "db/seed/igraci.txt"
YOUNG = {"Ethan Nwaneri","Luka Vušković","Lamine Yamal","Chris Rigg","Andrija Maksimović","Pau Cubarsí","Josh King","Kaye Furo","Adrian Przyborek","Marc Bernal","Kendry Páez","Estêvão","Franco Mastantuono","Francesco Camarda","Charalampos Kostoulas","Lennart Karl","Honest Ahanor","Ayyoub Bouaddi","Prosper Peter","Harrison Armstrong","Rio Ngumoha","Robinio Vaz","Kader Meïté","Ibrahim Mbaye","Khalis Merah","Diego Aguado","Alexander Røssing-Lelesiit","Mateus Mané","Rudy Matondo"}  # rođeni 2007+ s >=50 seniorskih nastupa (TM performance-game)
FIX = {"Joël Matip": 1991}
d = json.load(open(src, encoding="utf8"))
def norm(s): return re.sub(r"[^a-z0-9]", "", unicodedata.normalize("NFD", s.lower().replace("đ","d")).encode("ascii","ignore").decode())
CL = {"Man City":"Manchester City","PSG":"Paris Saint-Germain","Man United":"Manchester United","Man Utd":"Manchester United","Atlético":"Atlético Madrid",
"FC Bayern":"Bayern München","Dortmund":"Borussia Dortmund","Leverkusen":"Bayer Leverkusen","Leipzig":"RB Leipzig","Newcastle":"Newcastle United",
"Bournemouth":"Bournemouth","Sevilla FC":"Sevilla","Wolves":"Wolverhampton","Leeds":"Leeds United","Nott'm Forest":"Nottingham Forest",
"Salzburg":"Red Bull Salzburg","FC Schalke 04":"Schalke 04","Frankfurt":"Eintracht Frankfurt","Leicester":"Leicester City","Athletic Club":"Athletic Bilbao",
"R. Strasbourg":"Strasbourg","FC Metz":"Metz","Mönchengladbach":"Borussia Mönchengladbach","FC Lorient":"Lorient","FC Nantes":"Nantes","Miami":"Inter Miami",
"Freiburg":"SC Freiburg","Ipswich":"Ipswich Town","GNK Dinamo":"Dinamo Zagreb","D. Zagreb":"Dinamo Zagreb","FC Dinamo":"Dinamo Bukurešt","Sheff Utd":"Sheffield United","Celta":"Celta Vigo",
"Atlético-MG":"Atlético Mineiro","FC Groningen":"Groningen","Shakhtar":"Shakhtar Donetsk","Mainz":"Mainz 05","AZ Alkmaar":"AZ Alkmaar","G. Bordeaux":"Bordeaux",
"AEK Athens":"AEK Atena","Union Berlin":"Union Berlin","Málaga CF":"Málaga","1.FC Köln":"Köln","Norwich":"Norwich City","Basaksehir":"İstanbul Başakşehir",
"Athletico-PR":"Athletico Paranaense","Atlético-PR":"Athletico Paranaense","LAFC":"Los Angeles FC","Red Star":"Crvena zvezda","Swansea":"Swansea City","Milan":"AC Milan",
"FC Empoli":"Empoli","Monza":"Monza","Zenit S-Pb":"Zenit","FC Sochaux":"Sochaux","Stade Reims":"Reims","1.FC Nuremberg":"Nürnberg","SM Caen":"Caen","Granada CF":"Granada",
"FC Zürich":"FC Zürich","Coventry":"Coventry City","AJ Auxerre":"Auxerre","Bristol City":"Bristol City","Blackburn":"Blackburn Rovers","West Brom":"West Bromwich Albion",
"RCD Mallorca":"Mallorca","AC Parma":"Parma","SC Bastia":"Bastia","UD Las Palmas":"Las Palmas","1860 Munich":"1860 München","SD Eibar":"Eibar","Elche CF":"Elche",
"CA Osasuna":"Osasuna","Dnipro":"Dnipro","VfL Bochum":"VfL Bochum","Vit. Guimarães":"Vitória Guimarães","Greuther Fürth":"Greuther Fürth","UD Almería":"Almería",
"Real Betis":"Real Betis","Real Madrid":"Real Madrid","Barcelona":"Barcelona","Inter":"Inter","Hertha BSC":"Hertha BSC","Dep. A Coruña":"Deportivo La Coruña","QPR":"Queens Park Rangers",
"Man Utd":"Manchester United","W. Bremen":"Werder Bremen","Werder Bremen":"Werder Bremen","Hamburg":"Hamburg","Stuttgart":"Stuttgart","Hoffenheim":"Hoffenheim","Wolfsburg":"Wolfsburg",
"Marseille":"Marseille","Lyon":"Lyon","Monaco":"Monaco","Lille":"Lille","Rennes":"Rennes","Nice":"Nice","Lens":"Lens","Montpellier":"Montpellier","Toulouse":"Toulouse","Saint-Étienne":"Saint-Étienne",
"Man. City":"Manchester City","Spurs":"Tottenham","Tottenham":"Tottenham","West Ham":"West Ham","Crystal Palace":"Crystal Palace","Everton":"Everton","Aston Villa":"Aston Villa","Fulham":"Fulham",
"Brighton":"Brighton","Brentford":"Brentford","Burnley":"Burnley","Southampton":"Southampton","Watford":"Watford","Stoke":"Stoke City","Sunderland":"Sunderland","Hull":"Hull City","Derby":"Derby County",
"Napoli":"Napoli","Roma":"Roma","Lazio":"Lazio","Juventus":"Juventus","Fiorentina":"Fiorentina","Atalanta":"Atalanta","Torino":"Torino","Sampdoria":"Sampdoria","Genoa":"Genoa","Udinese":"Udinese","Bologna":"Bologna","Cagliari":"Cagliari",
"Valencia":"Valencia","Villarreal":"Villarreal","Real Sociedad":"Real Sociedad","Espanyol":"Espanyol","Levante":"Levante","Cádiz":"Cádiz","Alavés":"Alavés","Rayo Vallecano":"Rayo Vallecano",
"Porto":"Porto","Benfica":"Benfica","Sporting":"Sporting","Ajax":"Ajax","PSV":"PSV","Feyenoord":"Feyenoord","Galatasaray":"Galatasaray","Fenerbahçe":"Fenerbahçe","Beşiktaş":"Beşiktaş",
"Hajduk":"Hajduk Split","Olympiacos":"Olympiacos","Panathinaikos":"Panathinaikos","Celtic":"Celtic","Rangers":"Rangers","Zenit":"Zenit","Spartak Moscow":"Spartak Moskva","CSKA Moscow":"CSKA Moskva",
"Boca":"Boca Juniors","River Plate":"River Plate","Santos":"Santos","Flamengo":"Flamengo","Corinthians":"Corinthians","Palmeiras":"Palmeiras","São Paulo":"São Paulo","Grêmio":"Grêmio","Internacional":"Internacional","Cruzeiro":"Cruzeiro"}
JUNK = re.compile(r"(Yth|Yout|You\b|Aca\b|Jgd|Jugend|Jeugd|Sub-?\d|U ?\d\d|Res\.|Reserv|Next Gen|Athletic$|Atlètic|Basconia|Castilla|Liefering|Atl\.|\bC$| B$| II$|Génération Foot|JMG|Amateur|Juvenil)", re.I)
def club(c):
    c=c.strip()
    if JUNK.search(c) and c not in ("Athletic Club",): return None
    c=CL.get(c,c)
    return {"VfB Stuttgart":"Stuttgart","VfL Wolfsburg":"Wolfsburg","Hamburger SV":"Hamburg","Wolverhampton Wanderers":"Wolverhampton","AFC Bournemouth":"Bournemouth","Šahtar Donjeck":"Shakhtar Donetsk","Hertha Berlin":"Hertha BSC","Boca":"Boca Juniors"}.get(c,c)
CO = {"England":"Engleska","Spain":"Španjolska","France":"Francuska","Brazil":"Brazil","Germany":"Njemačka","Italy":"Italija","Netherlands":"Nizozemska","Argentina":"Argentina","Belgium":"Belgija","Portugal":"Portugal","Cote d'Ivoire":"Obala Slonovače","Serbia":"Srbija","Senegal":"Senegal","Morocco":"Maroko","Croatia":"Hrvatska","Sweden":"Švedska","Uruguay":"Urugvaj","Denmark":"Danska","Colombia":"Kolumbija","Austria":"Austrija","Switzerland":"Švicarska","Nigeria":"Nigerija","United States":"SAD","Ukraine":"Ukrajina","Türkiye":"Turska","Poland":"Poljska","Cameroon":"Kamerun","Japan":"Japan","Algeria":"Alžir","Mali":"Mali","Wales":"Wales","Norway":"Norveška","Greece":"Grčka","Scotland":"Škotska","Ghana":"Gana","Czech Republic":"Češka","Ecuador":"Ekvador","Kosovo":"Kosovo","Montenegro":"Crna Gora","Bosnia-Herzegovina":"Bosna i Hercegovina","Slovakia":"Slovačka","Iceland":"Island","Korea, South":"Južna Koreja","Romania":"Rumunjska","Slovenia":"Slovenija","Mexico":"Meksiko","Albania":"Albanija","Paraguay":"Paragvaj","Ireland":"Irska","DR Congo":"DR Kongo","Canada":"Kanada","Georgia":"Gruzija","Northern Ireland":"Sjeverna Irska","Togo":"Togo","Chile":"Čile","Egypt":"Egipat","Russia":"Rusija","Guinea":"Gvineja","Jamaica":"Jamajka","Hungary":"Mađarska","Burkina Faso":"Burkina Faso","Bulgaria":"Bugarska","Armenia":"Armenija","Gabon":"Gabon","Central African Republic":"Srednjoafrička Republika","Venezuela":"Venezuela","North Macedonia":"Sjeverna Makedonija","Guinea-Bissau":"Gvineja Bisau","The Gambia":"Gambija","Uzbekistan":"Uzbekistan","Dominican Republic":"Dominikanska Republika"}
CO.update({'Tunisia': 'Tunis', 'Peru': 'Peru', 'Martinique': 'Martinik', 'Australia': 'Australija', 'Angola': 'Angola', 'Iran': 'Iran', 'Finland': 'Finska', 'Zimbabwe': 'Zimbabve', 'Guadeloupe': 'Guadeloupe', 'Israel': 'Izrael', 'Indonesia': 'Indonezija', 'South Africa': 'Južnoafrička Republika', 'Congo': 'Kongo', 'Sierra Leone': 'Sijera Leone', 'Burundi': 'Burundi', 'Honduras': 'Honduras', 'Kenya': 'Kenija', 'Costa Rica': 'Kostarika', 'Equatorial Guinea': 'Ekvatorska Gvineja', 'Suriname': 'Surinam', 'Comoros': 'Komori', 'Benin': 'Benin', 'New Zealand': 'Novi Zeland', 'Mozambique': 'Mozambik', 'Curacao': 'Curaçao', 'Cape Verde': 'Zelenortski Otoci', 'Malta': 'Malta', 'Haiti': 'Haiti', 'Belarus': 'Bjelorusija', 'French Guiana': 'Francuska Gvajana', 'Oman': 'Oman', 'Trinidad and Tobago': 'Trinidad i Tobago', 'Kazakhstan': 'Kazahstan', 'Syria': 'Sirija', 'New Caledonia': 'Nova Kaledonija', 'Cyprus': 'Cipar', 'Bangladesh': 'Bangladeš', 'Panama': 'Panama', 'Luxembourg': 'Luksemburg', 'Korea, North': 'Sjeverna Koreja', 'Zambia': 'Zambija', 'Jordan': 'Jordan', 'Latvia': 'Latvija', 'Saudi Arabia': 'Saudijska Arabija', 'Lithuania': 'Litva'})
PO = {"Goalkeeper":"Vratar","Centre-Back":"Branič","Left-Back":"Branič","Right-Back":"Branič","Central Midfield":"Vezni","Defensive Midfield":"Vezni","Attacking Midfield":"Vezni","Left Midfield":"Vezni","Right Midfield":"Vezni","Left Winger":"Krilo","Right Winger":"Krilo","Centre-Forward":"Napadač","Second Striker":"Napadač"}
have=set(); surn={}
for ln in open(existing,encoding="utf8"):
    if ln.startswith("#") or "|" not in ln: continue
    p=[x.strip() for x in ln.split("|")]
    have.add(norm(p[0]))
    for a in p[1].split(","): have.add(norm(a)); 
out=[]; used=set(have); skipped=[]
for p in sorted(d,key=lambda x:-x["mv"]):
    if norm(p["name"]) in have: continue
    p["born"]=FIX.get(p["name"],p["born"]); p["ps"]=p.get("ps") or ""
    young=p["born"]>=2007
    if young and p["name"] not in YOUNG: continue
    if not (1960<=p["born"]<=2010) or p["ps"] not in PO or p["nat"] not in CO: skipped.append((p["name"],p["born"],p["nat"],p["ps"])); continue
    cs=[]
    for c in p["chain"].split(" > "):
        c=club(c)
        if c and (not cs or cs[-1]!=c): cs.append(c)
    if len(cs)<(2 if young else 3): continue
    parts=p["name"].split()
    al=[]
    if len(parts)>1:
        s=norm(parts[-1])
        if s not in used and len(s)>3: al.append(parts[-1]); used.add(s)
    used.add(norm(p["name"]))
    out.append(f"{p['name']} | {', '.join(al)} | {CO[p['nat']]} | {PO[p['ps']]} | {p['born']} | {' > '.join(cs)}")
print("\n".join(out))
sys.stderr.write(f"{len(out)} novih, preskočeno {len(skipped)}: {skipped[:8]}\n")

begin;
create schema forge_ranked;
revoke all on schema forge_ranked from public,anon,authenticated;
alter default privileges in schema forge_ranked revoke execute on functions from public;

create table forge_ranked.versions(
 id smallint primary key, label text not null unique,
 recent_days integer not null check(recent_days between 30 and 180),
 min_days integer not null check(min_days between 2 and 10),
 family_coverage numeric not null check(family_coverage between .50 and 1)
);
insert into forge_ranked.versions values(1,'Olympus · reglas privadas v1',90,2,.60);
create table forge_ranked.divisions(
 ordinal smallint primary key check(ordinal between 1 and 34),
 tier text not null, division text, floor integer not null unique,
 ceiling integer not null, check(floor<=ceiling and ceiling<=1000), unique(tier,division)
);
insert into forge_ranked.divisions
select ((i-1)*3+j)::smallint,tier,(array['I','II','III'])[j],
    (i-1)*80+(j-1)*27,(i-1)*80+(array[26,53,79])[j]
from unnest(array['basura','croqueta','dedeador','hierro','bronce','plata','oro','platino','diamante','gorila','titan'])
with ordinality as tiers(tier,i) cross join generate_series(1,3) j;
insert into forge_ranked.divisions values(34,'olimpo',null,880,1000);

create table forge_ranked.families(
 version smallint references forge_ranked.versions, id text, muscle text not null,
 label text not null, weight numeric not null check(weight>0 and weight<=1),
 primary key(version,id)
);
insert into forge_ranked.families values
 (1,'incline','Pecho','Press inclinado',.30),(1,'horizontal','Pecho','Press plano',.30),
 (1,'decline','Pecho','Declinado y fondos',.15),(1,'fly','Pecho','Aperturas',.15),
 (1,'pecdeck','Pecho','Pec Deck',.10),
 (1,'vertical','Espalda','Jalones y dominadas',.40),(1,'row','Espalda','Remos',.45),(1,'pullover','Espalda','Pullovers',.15),
 (1,'curl','Bíceps','Curls convencionales',.35),(1,'preacher','Bíceps','Predicador',.25),(1,'hammer','Bíceps','Martillo',.20),(1,'curl-other','Bíceps','Otros curls',.20),
 (1,'pushdown','Tríceps','Extensiones en polea',.35),(1,'overhead','Tríceps','Extensión trasnuca',.30),(1,'triceps-press','Tríceps','Presses y fondos',.25),(1,'triceps-other','Tríceps','Otras extensiones',.10),
 (1,'shoulder-press','Hombros','Press militar',.30),(1,'lateral','Hombros','Elevaciones laterales',.35),(1,'rear','Hombros','Deltoides posterior',.25),(1,'front','Hombros','Elevaciones frontales',.10),
 (1,'quad','Pierna','Cuádriceps',.30),(1,'ham','Pierna','Isquiotibiales',.25),(1,'glute','Pierna','Glúteos',.20),(1,'calf','Pierna','Gemelos',.15),(1,'adductor','Pierna','Aductores y abductores',.10),
 (1,'wrist-flex','Antebrazos','Flexión',.30),(1,'wrist-extend','Antebrazos','Extensión',.30),(1,'grip','Antebrazos','Agarre',.30),(1,'rotation','Antebrazos','Rotación',.10),
 (1,'shrug','Trapecios','Encogimientos',.60),(1,'y-raise','Trapecios','Otros movimientos',.40),
 (1,'ab-flex','Abdominales','Flexión',.35),(1,'stability','Abdominales','Estabilidad',.35),(1,'leg-raise','Abdominales','Elevaciones de piernas',.20),(1,'ab-rotation','Abdominales','Rotación',.10),
 (1,'walk','Cardio','Caminata',.25),(1,'run','Cardio','Carrera',.25),(1,'bike','Cardio','Bicicleta',.25),(1,'erg','Cardio','Ergómetros y escaladora',.25);

create table forge_ranked.exercise_rules(
 version smallint not null, exercise text references public.forge_catalog(id),
 family text not null, subgroup text,
 model text not null check(model in ('external','unilateral','body','assisted','weighted','isometric','cardio','cardio_duration')),
 mode text not null, equipment text not null, side text not null,
 reference numeric not null check(reference>0),
 relative_reference numeric check(relative_reference>0),
 calibration text not null check(calibration in ('game','provisional')),
 compatible_machine text,
 primary key(version,exercise),
 foreign key(version,family) references forge_ranked.families
);

create table forge_ranked.seasons(
 id text primary key, name text not null, starts date not null, ends date not null,
 version smallint not null references forge_ranked.versions,
 check(ends>starts), unique(starts), exclude using gist(daterange(starts,ends,'[)') with &&)
);
insert into forge_ranked.seasons
select to_char(day,'YYYY')||'-t'||extract(quarter from day)::int,
 'Olimpo · '||to_char(day,'YYYY')||' T'||extract(quarter from day)::int,
 day::date,(day+interval '3 months')::date,1
from generate_series(timestamp '2010-01-01',timestamp '2050-10-01',interval '3 months') day;

create table forge_ranked.marks(
 owner uuid references forge_private.members(uid) on delete cascade, workout text,
 version smallint not null, exercise text not null,
 mode text not null check(mode in ('absolute','relative')), day date not null,
 points integer not null check(points between 0 and 1000), calibrated boolean not null, record jsonb not null,
 primary key(owner,workout,version,exercise,mode),
 foreign key(version,exercise) references forge_ranked.exercise_rules
);
create index forge_ranked_marks_owner_day on forge_ranked.marks(owner,version,day desc);
create table forge_ranked.snapshots(
 owner uuid references forge_private.members(uid) on delete cascade,
 version smallint references forge_ranked.versions, period text, as_of date not null,
 data jsonb not null, primary key(owner,version,period)
);
create table forge_ranked.indexed_owners(
 owner uuid references forge_private.members(uid) on delete cascade,
 version smallint references forge_ranked.versions, primary key(owner,version)
);
create table forge_ranked.checkpoints(
 owner uuid references forge_private.members(uid) on delete cascade,
 version smallint references forge_ranked.versions, day date,
 data jsonb not null, primary key(owner,version,day)
);
create table forge_ranked.pending(
 owner uuid primary key references forge_private.members(uid) on delete cascade,
 workout text not null, count integer not null check(count>=1), announce boolean not null, validate_history boolean not null
);
create table forge_ranked.events(
 id bigint generated always as identity primary key,
 owner uuid not null references forge_private.members(uid) on delete cascade,
 workout text not null, version smallint not null references forge_ranked.versions,
 season text references forge_ranked.seasons, scope text not null,
 subject text not null, mode text not null,
 before_rank smallint references forge_ranked.divisions, after_rank smallint not null references forge_ranked.divisions,
 before_points integer, after_points integer not null,
 data jsonb not null, captured timestamptz not null default now(), seen boolean not null default false,
 unique(owner,workout,version,scope,subject,mode,after_rank)
);
create index forge_ranked_events_owner on forge_ranked.events(owner,captured desc);
create table forge_ranked.titles(
 id text primary key,title text not null unique,rarity text not null,
 condition text not null, metric text not null, subject text, target integer not null check(target>0),
 check(rarity in ('common','uncommon','rare','epic','legendary','mythic','secret'))
);
create table forge_ranked.user_titles(
 owner uuid references forge_private.members(uid) on delete cascade,
 title text references forge_ranked.titles(id), earned timestamptz not null default now(),
 workout text, seen boolean not null default false, primary key(owner,title)
);
create table forge_ranked.equipped(
 owner uuid primary key, title text not null,
 foreign key(owner,title) references forge_ranked.user_titles(owner,title) on delete cascade
);
create table forge_ranked.season_rewards(
 owner uuid references forge_private.members(uid) on delete cascade,
 season text references forge_ranked.seasons(id), rank smallint references forge_ranked.divisions,
 points integer not null, earned timestamptz not null default now(), primary key(owner,season)
);

do $$
declare r record;
begin
 for r in select tablename from pg_tables where schemaname='forge_ranked' loop
   execute format('alter table forge_ranked.%I enable row level security',r.tablename);
 end loop;
end $$;
revoke all on all tables in schema forge_ranked from public,anon,authenticated;

-- Curvas iniciales de gamificación privada. Las máquinas requieren calibración por variante.
insert into forge_ranked.exercise_rules values
 (1,'ex-001','incline','Pecho superior','external','dumbbell','Mancuernas','Bilateral',65,0.722,'game',null),
 (1,'ex-002','incline','Pecho superior','external','smith','Smith','Bilateral',155,1.722,'provisional',null),
 (1,'ex-003','horizontal','Pecho medio','external','total','Barra','Bilateral',180,2.0,'game',null),
 (1,'ex-004','horizontal','Pecho medio','external','dumbbell','Mancuernas','Bilateral',76,0.844,'game',null),
 (1,'ex-005','horizontal','Pecho medio','external','smith','Smith','Bilateral',180,2.0,'provisional',null),
 (1,'ex-006','decline','Pecho inferior','external','total','Barra','Bilateral',165,1.833,'game',null),
 (1,'ex-007','decline','Pecho inferior','external','dumbbell','Mancuernas','Bilateral',69,0.767,'game',null),
 (1,'ex-008','pecdeck','Pecho medio','external','total','Otro','Bilateral',105,1.167,'provisional',null),
 (1,'ex-009','horizontal','Pecho medio','external','total','Máquina','Bilateral',180,2.0,'provisional',null),
 (1,'ex-010','incline','Pecho superior','external','total','Máquina','Bilateral',155,1.722,'provisional',null),
 (1,'ex-011','decline','Pecho inferior','external','total','Máquina','Bilateral',165,1.833,'provisional',null),
 (1,'ex-012','fly','Pecho superior','external','total','Polea','Bilateral',55,0.611,'provisional',null),
 (1,'ex-013','fly','Pecho medio','external','total','Polea','Bilateral',55,0.611,'provisional',null),
 (1,'ex-014','fly','Pecho inferior','external','total','Polea','Bilateral',55,0.611,'provisional',null),
 (1,'ex-015','horizontal','Pecho medio','body','body','Peso corporal','Bilateral',45,null,'game',null),
 (1,'ex-016','horizontal','Pecho medio','body','body','Peso corporal','Bilateral',45,null,'game',null),
 (1,'ex-017','incline','Pecho superior','external','total','Barra','Bilateral',155,1.722,'game',null),
 (1,'ex-018','decline','Pecho inferior','external','smith','Smith','Bilateral',165,1.833,'provisional',null),
 (1,'ex-019','fly','Pecho medio','external','dumbbell','Mancuernas','Bilateral',23,0.256,'game',null),
 (1,'ex-020','fly','Pecho superior','external','dumbbell','Mancuernas','Bilateral',23,0.256,'game',null),
 (1,'ex-021','decline','Pecho inferior','body','body','Peso corporal','Bilateral',32,null,'game',null),
 (1,'ex-022','decline','Pecho inferior','assisted','assisted','Peso corporal','Bilateral',32,null,'game',null),
 (1,'ex-023','horizontal','Pecho medio','unilateral','unilateral','Máquina','Unilateral',76,0.844,'provisional',null),
 (1,'ex-024','horizontal','Pecho medio','external','total','Polea','Bilateral',180,2.0,'provisional',null),
 (1,'ex-025','pushdown',null,'external','total','Otro','Bilateral',85,0.944,'provisional',null),
 (1,'ex-026','pushdown',null,'external','total','Barra','Bilateral',85,0.944,'game',null),
 (1,'ex-027','pushdown',null,'unilateral','unilateral','Otro','Unilateral',36,0.4,'game',null),
 (1,'ex-028','pushdown',null,'external','total','Otro','Bilateral',85,0.944,'provisional',null),
 (1,'ex-029','overhead',null,'external','total','Otro','Bilateral',76,0.844,'game',null),
 (1,'ex-030','overhead',null,'external','total','Otro','Bilateral',76,0.844,'game',null),
 (1,'ex-031','triceps-other',null,'external','total','Máquina','Bilateral',50,0.556,'provisional',null),
 (1,'ex-032','triceps-press',null,'external','total','Barra','Bilateral',145,1.611,'game',null),
 (1,'ex-033','triceps-press',null,'external','total','Barra','Bilateral',145,1.611,'game',null),
 (1,'ex-034','triceps-press',null,'external','dumbbell','Mancuernas','Bilateral',61,0.678,'game',null),
 (1,'ex-035','triceps-press',null,'external','total','Polea','Bilateral',145,1.611,'provisional',null),
 (1,'ex-036','triceps-press',null,'external','total','Otro','Bilateral',145,1.611,'game',null),
 (1,'ex-037','overhead',null,'unilateral','unilateral','Mancuernas','Unilateral',32,0.356,'game',null),
 (1,'ex-038','overhead',null,'external','dumbbell','Mancuernas','Bilateral',32,0.356,'game',null),
 (1,'ex-039','overhead',null,'external','total','Otro','Bilateral',76,0.844,'provisional',null),
 (1,'ex-040','triceps-other',null,'external','dumbbell','Mancuernas','Bilateral',21,0.233,'game',null),
 (1,'ex-041','triceps-other',null,'external','total','Polea','Bilateral',50,0.556,'provisional',null),
 (1,'ex-042','triceps-press',null,'body','body','Peso corporal','Bilateral',32,null,'game',null),
 (1,'ex-043','vertical','Dorsales','external','total','Polea','Bilateral',135,1.5,'provisional',null),
 (1,'ex-044','vertical','Dorsales','external','total','Polea','Bilateral',135,1.5,'provisional',null),
 (1,'ex-045','vertical','Dorsales','unilateral','unilateral','Polea','Unilateral',57,0.633,'provisional',null),
 (1,'ex-046','row','Espalda media','external','total','Polea','Bilateral',150,1.667,'provisional',null),
 (1,'ex-047','row','Espalda media','external','total','Polea','Bilateral',150,1.667,'provisional',null),
 (1,'ex-048','row','Espalda media','unilateral','unilateral','Polea','Unilateral',63,0.7,'provisional',null),
 (1,'ex-049','row','Espalda media','external','dumbbell','Mancuernas','Bilateral',63,0.7,'game',null),
 (1,'ex-050','row','Espalda media','unilateral','unilateral','Mancuernas','Unilateral',63,0.7,'game',null),
 (1,'ex-051','row','Espalda media','external','total','Barra','Bilateral',150,1.667,'game',null),
 (1,'ex-052','row','Espalda media','external','total','Otro','Bilateral',150,1.667,'game',null),
 (1,'ex-053','vertical','Dorsales','external','total','Máquina','Bilateral',135,1.5,'provisional',null),
 (1,'ex-054','vertical','Dorsales','unilateral','unilateral','Máquina','Unilateral',57,0.633,'provisional',null),
 (1,'ex-055','pullover','Dorsales','external','total','Polea','Bilateral',70,0.778,'provisional',null),
 (1,'ex-056','pullover','Dorsales','external','total','Polea','Bilateral',70,0.778,'provisional',null),
 (1,'ex-057','vertical','Dorsales','body','body','Peso corporal','Bilateral',25,null,'game',null),
 (1,'ex-058','vertical','Dorsales','body','body','Peso corporal','Bilateral',25,null,'game',null),
 (1,'ex-059','vertical','Dorsales','body','body','Peso corporal','Bilateral',25,null,'game',null),
 (1,'ex-060','vertical','Dorsales','assisted','assisted','Peso corporal','Bilateral',25,null,'game',null),
 (1,'ex-061','vertical','Dorsales','body','body','Peso corporal','Bilateral',25,null,'game',null),
 (1,'ex-062','row','Espalda media','external','total','Otro','Bilateral',150,1.667,'game',null),
 (1,'ex-063','row','Espalda media','external','smith','Smith','Bilateral',150,1.667,'provisional',null),
 (1,'ex-064','row','Espalda media','external','total','Máquina','Bilateral',150,1.667,'provisional',null),
 (1,'ex-065','row','Espalda media','unilateral','unilateral','Máquina','Unilateral',63,0.7,'provisional',null),
 (1,'ex-066','row','Espalda media','external','dumbbell','Mancuernas','Bilateral',63,0.7,'game',null),
 (1,'ex-067','vertical','Dorsales','external','total','Otro','Bilateral',135,1.5,'game',null),
 (1,'ex-068','pullover','Dorsales','external','dumbbell','Mancuernas','Bilateral',29,0.322,'game',null),
 (1,'ex-069','pullover','Dorsales','external','total','Máquina','Bilateral',70,0.778,'provisional',null),
 (1,'ex-070','quad','Cuádriceps','external','total','Barra','Bilateral',220,2.444,'game',null),
 (1,'ex-071','quad','Cuádriceps','external','smith','Smith','Bilateral',220,2.444,'provisional',null),
 (1,'ex-072','quad','Cuádriceps','external','total','Otro','Bilateral',158,1.756,'game',null),
 (1,'ex-073','quad','Cuádriceps','external','total','Otro','Bilateral',158,1.756,'game',null),
 (1,'ex-074','quad','Cuádriceps','external','total','Otro','Bilateral',220,2.444,'game',null),
 (1,'ex-075','quad','Cuádriceps','external','total','Otro','Bilateral',220,2.444,'game',null),
 (1,'ex-076','quad','Cuádriceps','external','dumbbell','Mancuernas','Bilateral',92,1.022,'game',null),
 (1,'ex-077','quad','Cuádriceps','external','smith','Smith','Bilateral',220,2.444,'provisional',null),
 (1,'ex-078','quad','Cuádriceps','external','total','Otro','Bilateral',220,2.444,'provisional',null),
 (1,'ex-079','quad','Cuádriceps','external','total','Otro','Bilateral',220,2.444,'provisional',null),
 (1,'ex-080','quad','Cuádriceps','unilateral','unilateral','Otro','Unilateral',92,1.022,'provisional',null),
 (1,'ex-081','quad','Cuádriceps','external','total','Otro','Bilateral',220,2.444,'game',null),
 (1,'ex-082','quad','Cuádriceps','unilateral','unilateral','Otro','Unilateral',92,1.022,'game',null),
 (1,'ex-083','quad','Cuádriceps','external','dumbbell','Mancuernas','Bilateral',92,1.022,'game',null),
 (1,'ex-084','quad','Cuádriceps','external','smith','Smith','Bilateral',220,2.444,'provisional',null),
 (1,'ex-085','ham','Isquiotibiales','external','total','Otro','Bilateral',210,2.333,'game',null),
 (1,'ex-086','ham','Isquiotibiales','external','total','Otro','Bilateral',210,2.333,'game',null),
 (1,'ex-087','ham','Isquiotibiales','unilateral','unilateral','Otro','Unilateral',88,0.978,'game',null),
 (1,'ex-088','ham','Isquiotibiales','unilateral','unilateral','Otro','Unilateral',88,0.978,'game',null),
 (1,'ex-089','ham','Isquiotibiales','external','total','Barra','Bilateral',210,2.333,'game',null),
 (1,'ex-090','ham','Isquiotibiales','external','dumbbell','Mancuernas','Bilateral',88,0.978,'game',null),
 (1,'ex-091','ham','Isquiotibiales','external','smith','Smith','Bilateral',210,2.333,'provisional',null),
 (1,'ex-092','ham','Isquiotibiales','external','total','Barra','Bilateral',210,2.333,'game',null),
 (1,'ex-093','glute','Glúteos','external','total','Barra','Bilateral',220,2.444,'game',null),
 (1,'ex-094','glute','Glúteos','external','smith','Smith','Bilateral',220,2.444,'provisional',null),
 (1,'ex-095','glute','Glúteos','external','total','Máquina','Bilateral',220,2.444,'provisional',null),
 (1,'ex-096','glute','Glúteos','external','total','Polea','Bilateral',220,2.444,'provisional',null),
 (1,'ex-097','glute','Glúteos','external','total','Máquina','Bilateral',220,2.444,'provisional',null),
 (1,'ex-098','glute','Glúteos','external','total','Otro','Bilateral',220,2.444,'game',null),
 (1,'ex-099','glute','Glúteos','external','total','Otro','Bilateral',220,2.444,'game',null),
 (1,'ex-100','adductor','Aductores','external','total','Máquina','Bilateral',125,1.389,'provisional',null),
 (1,'ex-101','adductor','Abductores','external','total','Máquina','Bilateral',125,1.389,'provisional',null),
 (1,'ex-102','adductor','Abductores','unilateral','unilateral','Polea','Unilateral',52,0.578,'provisional',null),
 (1,'ex-103','calf','Gemelos','external','total','Otro','Bilateral',190,2.111,'game',null),
 (1,'ex-104','calf','Gemelos','external','total','Otro','Bilateral',190,2.111,'game',null),
 (1,'ex-105','calf','Gemelos','external','total','Otro','Bilateral',190,2.111,'provisional',null),
 (1,'ex-106','curl',null,'external','dumbbell','Mancuernas','Bilateral',32,0.356,'game',null),
 (1,'ex-107','curl',null,'unilateral','unilateral','Mancuernas','Unilateral',32,0.356,'game',null),
 (1,'ex-108','curl',null,'external','total','Barra','Bilateral',75,0.833,'game',null),
 (1,'ex-109','curl',null,'external','total','Barra','Bilateral',75,0.833,'game',null),
 (1,'ex-110','curl-other',null,'external','dumbbell','Mancuernas','Bilateral',27,0.3,'game',null),
 (1,'ex-111','hammer',null,'external','total','Otro','Bilateral',70,0.778,'game',null),
 (1,'ex-112','hammer',null,'unilateral','unilateral','Otro','Unilateral',29,0.322,'game',null),
 (1,'ex-113','hammer',null,'external','total','Otro','Bilateral',70,0.778,'game',null),
 (1,'ex-114','hammer',null,'external','total','Otro','Bilateral',70,0.778,'provisional',null),
 (1,'ex-115','preacher',null,'external','total','Barra','Bilateral',65,0.722,'game',null),
 (1,'ex-116','preacher',null,'external','dumbbell','Mancuernas','Bilateral',27,0.3,'game',null),
 (1,'ex-117','preacher',null,'external','total','Máquina','Bilateral',65,0.722,'provisional',null),
 (1,'ex-118','curl-other',null,'external','total','Otro','Bilateral',65,0.722,'game',null),
 (1,'ex-119','curl',null,'external','total','Polea','Bilateral',75,0.833,'provisional',null),
 (1,'ex-120','curl',null,'unilateral','unilateral','Polea','Unilateral',32,0.356,'provisional',null),
 (1,'ex-121','curl',null,'unilateral','unilateral','Otro','Unilateral',32,0.356,'game',null),
 (1,'ex-122','curl',null,'external','total','Otro','Bilateral',75,0.833,'game',null),
 (1,'ex-123','curl-other',null,'external','dumbbell','Mancuernas','Bilateral',27,0.3,'game',null),
 (1,'ex-124','curl-other',null,'external','total','Barra','Bilateral',65,0.722,'game',null),
 (1,'ex-125','curl',null,'external','total','Polea','Bilateral',75,0.833,'provisional',null),
 (1,'ex-126','preacher',null,'unilateral','unilateral','Polea','Unilateral',27,0.3,'provisional',null),
 (1,'ex-127','wrist-flex',null,'external','total','Barra','Bilateral',65,0.722,'game',null),
 (1,'ex-128','wrist-flex',null,'external','dumbbell','Mancuernas','Bilateral',27,0.3,'game',null),
 (1,'ex-129','wrist-extend',null,'external','total','Barra','Bilateral',48,0.533,'game',null),
 (1,'ex-130','wrist-extend',null,'external','dumbbell','Mancuernas','Bilateral',20,0.222,'game',null),
 (1,'ex-131','wrist-extend',null,'external','total','Barra','Bilateral',48,0.533,'game',null),
 (1,'ex-132','wrist-extend',null,'external','total','Polea','Bilateral',48,0.533,'provisional',null),
 (1,'ex-133','wrist-flex',null,'external','total','Polea','Bilateral',65,0.722,'provisional',null),
 (1,'ex-134','wrist-extend',null,'external','total','Polea','Bilateral',48,0.533,'provisional',null),
 (1,'ex-135','rotation',null,'external','dumbbell','Mancuernas','Bilateral',13,0.144,'game',null),
 (1,'ex-136','rotation',null,'external','dumbbell','Mancuernas','Bilateral',13,0.144,'game',null),
 (1,'ex-137','grip',null,'external','total','Otro','Bilateral',110,1.222,'game',null),
 (1,'ex-138','grip',null,'isometric','total','Barra','Bilateral',150,null,'game',null),
 (1,'ex-139','shoulder-press','Deltoides anterior','external','total','Barra','Bilateral',118,1.311,'game',null),
 (1,'ex-140','shoulder-press','Deltoides anterior','external','total','Barra','Bilateral',118,1.311,'game',null),
 (1,'ex-141','shoulder-press','Deltoides anterior','external','dumbbell','Mancuernas','Bilateral',50,0.556,'game',null),
 (1,'ex-142','shoulder-press','Deltoides anterior','external','smith','Smith','Bilateral',118,1.311,'provisional',null),
 (1,'ex-143','shoulder-press','Deltoides anterior','external','total','Máquina','Bilateral',118,1.311,'provisional',null),
 (1,'ex-144','shoulder-press','Deltoides anterior','unilateral','unilateral','Máquina','Unilateral',50,0.556,'provisional',null),
 (1,'ex-145','shoulder-press','Deltoides anterior','external','total','Otro','Bilateral',118,1.311,'game',null),
 (1,'ex-146','front','Deltoides anterior','external','dumbbell','Mancuernas','Bilateral',14,0.156,'game',null),
 (1,'ex-147','front','Deltoides anterior','external','total','Polea','Bilateral',35,0.389,'provisional',null),
 (1,'ex-148','lateral','Deltoides lateral','external','dumbbell','Mancuernas','Bilateral',23,0.256,'game',null),
 (1,'ex-149','lateral','Deltoides lateral','unilateral','unilateral','Mancuernas','Unilateral',23,0.256,'game',null),
 (1,'ex-150','lateral','Deltoides lateral','external','total','Otro','Bilateral',55,0.611,'game',null),
 (1,'ex-151','lateral','Deltoides lateral','unilateral','unilateral','Polea','Unilateral',23,0.256,'provisional',null),
 (1,'ex-152','lateral','Deltoides lateral','external','total','Polea','Bilateral',55,0.611,'provisional',null),
 (1,'ex-153','lateral','Deltoides lateral','external','total','Polea','Bilateral',55,0.611,'provisional',null),
 (1,'ex-154','lateral','Deltoides lateral','external','total','Máquina','Bilateral',55,0.611,'provisional',null),
 (1,'ex-155','rear','Deltoides posterior','external','dumbbell','Mancuernas','Bilateral',23,0.256,'game',null),
 (1,'ex-156','rear','Deltoides posterior','external','total','Otro','Bilateral',54,0.6,'game',null),
 (1,'ex-157','rear','Deltoides posterior','external','total','Otro','Bilateral',54,0.6,'provisional',null),
 (1,'ex-158','rear','Deltoides posterior','external','total','Polea','Bilateral',54,0.6,'provisional',null),
 (1,'ex-159','rear','Deltoides posterior','unilateral','unilateral','Polea','Unilateral',23,0.256,'provisional',null),
 (1,'ex-160','rear','Deltoides posterior','external','total','Otro','Bilateral',54,0.6,'provisional',null),
 (1,'ex-161','shrug',null,'external','dumbbell','Mancuernas','Bilateral',84,0.933,'game',null),
 (1,'ex-162','shrug',null,'external','total','Barra','Bilateral',200,2.222,'game',null),
 (1,'ex-163','shrug',null,'external','smith','Smith','Bilateral',200,2.222,'provisional',null),
 (1,'ex-164','shrug',null,'external','total','Máquina','Bilateral',200,2.222,'provisional',null),
 (1,'ex-165','shrug',null,'external','total','Polea','Bilateral',200,2.222,'provisional',null),
 (1,'ex-166','y-raise',null,'external','total','Otro','Bilateral',26,0.289,'game',null),
 (1,'ex-167','ab-flex',null,'body','body','Peso corporal','Bilateral',45,45,'game',null),
 (1,'ex-168','ab-flex',null,'external','total','Máquina','Bilateral',95,1.056,'provisional',null),
 (1,'ex-169','ab-flex',null,'body','body','Peso corporal','Bilateral',45,null,'provisional',null),
 (1,'ex-170','leg-raise',null,'body','total','Otro','Bilateral',32,32,'game',null),
 (1,'ex-171','leg-raise',null,'body','total','Otro','Bilateral',32,32,'game',null),
 (1,'ex-172','leg-raise',null,'body','total','Otro','Bilateral',32,32,'game',null),
 (1,'ex-173','stability',null,'isometric','duration','Peso corporal','Bilateral',180,180,'game',null),
 (1,'ex-174','stability',null,'isometric','duration','Peso corporal','Bilateral',180,180,'game',null),
 (1,'ex-175','stability',null,'body','body','Peso corporal','Bilateral',32,32,'game',null),
 (1,'ex-176','ab-flex',null,'body','total','Otro','Bilateral',45,45,'game',null),
 (1,'ex-177','ab-rotation',null,'external','total','Polea','Bilateral',66,0.733,'provisional',null),
 (1,'ex-178','ab-rotation',null,'external','total','Otro','Bilateral',66,0.733,'provisional',null),
 (1,'ex-179','walk',null,'cardio','cardio','Cinta','Bilateral',8,null,'game',null),
 (1,'ex-180','run',null,'cardio','cardio','Cinta','Bilateral',21,null,'game',null),
 (1,'ex-181','bike',null,'cardio','cardio','Bicicleta','Bilateral',38,null,'game',null),
 (1,'ex-182','bike',null,'cardio','cardio','Bicicleta','Bilateral',19,null,'game',null),
 (1,'ex-183','erg',null,'cardio_duration','cardio','Otro','Bilateral',1800,null,'provisional',null),
 (1,'ex-184','erg',null,'cardio','cardio','Otro','Bilateral',19,null,'game',null),
 (1,'ex-185','run',null,'cardio','cardio','Otro','Bilateral',21,null,'game',null),
 (1,'ex-186','walk',null,'cardio','cardio','Otro','Bilateral',8,null,'game',null);

insert into forge_ranked.titles values
 ('dedo','Dedeador de élite','uncommon','Alcanza Dedeador Profesional III en antebrazos.','muscle','Antebrazos',214),
 ('croqueta','Croqueta con patas','common','Alcanza Croqueta I o superior en cualquier rango definitivo.','best',null,80),
 ('preplaya','El rey del preplaya','rare','Clasifica cinco grupos del tren superior.','upper',null,5),
 ('pollo','Patas de pollo','common','Obtén un rango definitivo en pierna.','muscle','Pierna',1),
 ('fantasma','El fantasma del gimnasio','secret','Vuelve tras una pausa de al menos 21 días.','return',null,21),
 ('mancuernas','Domador de mancuernas','uncommon','Clasifica tres ejercicios diferentes con mancuernas.','equipment','Mancuernas',3),
 ('terror','El terror del gimnasio','epic','Clasifica siete grupos musculares.','muscles',null,7),
 ('poleas','Destructor de poleas','epic','Clasifica tres familias de polea con identificación compatible.','machine-families',null,3),
 ('adicto','Adicto al press','uncommon','Registra press plano válido en doce fechas distintas.','family-days','horizontal',12),
 ('maquina','El que nunca encuentra una máquina libre','common','Clasifica seis ejercicios con barra.','equipment','Barra',6),
 ('descansos','Profesor de descansos','uncommon','Configura o registra descansos de al menos 60 s en ocho sesiones de días distintos.','rest-days',null,8),
 ('espejos','Inspector de espejos','common','Registra sesiones válidas en cinco fechas distintas.','days',null,5),
 ('superseries','El señor de las superseries','rare','Registra superseries en ocho fechas distintas.','superset-days',null,8),
 ('rebozado','Croqueta evolucionada','rare','Alcanza Hierro I o superior.','best',null,240),
 ('gorila','Gorila certificado','legendary','Alcanza Gorila I en un grupo muscular.','muscle-count','720',1),
 ('pecho','Pecho de acero','epic','Logra al menos 640 puntos de rango definitivo en pecho.','muscle','Pecho',640),
 ('armario','Espalda de armario','epic','Logra al menos 640 puntos de rango definitivo en espalda.','muscle','Espalda',640),
 ('popeye','Brazos de Popeye','epic','Logra al menos 640 puntos de rango definitivo en bíceps.','muscle','Bíceps',640),
 ('hidraulico','Tríceps hidráulico','epic','Logra al menos 640 puntos de rango definitivo en tríceps.','muscle','Tríceps',640),
 ('hombros','Hombros 3D','epic','Logra al menos 640 puntos de rango definitivo en hombros.','muscle','Hombros',640),
 ('agarre','Agarre de gorila','legendary','Logra al menos 720 puntos de rango definitivo en antebrazos.','muscle','Antebrazos',720),
 ('antebrazos','Antebrazos de hierro','uncommon','Logra al menos 240 puntos de rango definitivo en antebrazos.','muscle','Antebrazos',240),
 ('toro','Cuello de toro','epic','Logra al menos 640 puntos de rango definitivo en trapecios.','muscle','Trapecios',640),
 ('tableta','Tableta de chocolate','epic','Logra al menos 640 puntos de rango definitivo en abdominales.','muscle','Abdominales',640),
 ('pulmones','Pulmones de Fórmula 1','epic','Logra al menos 640 puntos de rango definitivo en cardio.','muscle','Cardio',640),
 ('pierna','No se salta pierna','epic','Cumple tu objetivo personal de series directas de pierna en cuatro semanas completas.','leg-weeks',null,4),
 ('cuadriceps','Cuádriceps de acero','epic','Consigue 640 puntos en un ejercicio definitivo de la familia indicada.','family','quad',640),
 ('demonio','El demonio del press','legendary','Consigue 720 puntos en un ejercicio definitivo de la familia indicada.','family','incline|horizontal|decline',720),
 ('curl','Rey del curl','epic','Consigue 640 puntos en un ejercicio definitivo de la familia indicada.','family','curl|preacher|hammer|curl-other',640),
 ('remos','Señor de los remos','epic','Consigue 640 puntos en un ejercicio definitivo de la familia indicada.','family','row',640),
 ('dominadas','Maestro de las dominadas','epic','Consigue 640 puntos en un ejercicio definitivo de la familia indicada.','family','vertical',640),
 ('sentadillas','Destructor de sentadillas','legendary','Consigue 720 puntos en un ejercicio definitivo de la familia indicada.','family','quad',720),
 ('forjado','Forjado en hierro','uncommon','Alcanza 240 puntos en un rango definitivo.','best',null,240),
 ('bronce','Guerrero de bronce','uncommon','Alcanza 320 puntos en un rango definitivo.','best',null,320),
 ('plata','Caballero de plata','rare','Alcanza 400 puntos en un rango definitivo.','best',null,400),
 ('oro','Rey del oro','rare','Alcanza 480 puntos en un rango definitivo.','best',null,480),
 ('platino','Alma de platino','epic','Alcanza 560 puntos en un rango definitivo.','best',null,560),
 ('diamante','Diamante en bruto','epic','Alcanza 640 puntos en un rango definitivo.','best',null,640),
 ('supremo','Gorila supremo','legendary','Alcanza 720 puntos en un rango definitivo.','best',null,720),
 ('repeticion','La última repetición','epic','Clasifica diez ejercicios distintos.','exercises',null,10),
 ('jefe','El jefe final','legendary','Alcanza Oro I en tres músculos.','muscle-count','480',3),
 ('zeus','Hijo de Zeus','legendary','Alcanza Titán I en un grupo muscular.','muscle-count','800',1),
 ('dios','Dios del hierro','mythic','Alcanza Titán I en tres grupos musculares.','muscle-count','800',3),
 ('heredero','Heredero del Olimpo','mythic','Alcanza Olimpo en un ejercicio.','exercise',null,880),
 ('conquistador','Conquistador del Olimpo','mythic','Alcanza Olimpo en un músculo.','muscle-count','880',1),
 ('inmortal','Inmortal','secret','Alcanza Olimpo en el rango global.','global',null,880),
 ('paso','Primer paso','common','Registra tu primera sesión válida.','days',null,1),
 ('aprendiz','Aprendiz de la forja','common','Registra sesiones válidas en 10 fechas distintas.','days',null,10),
 ('veterano','Veterano del gimnasio','epic','Registra sesiones válidas en 100 fechas distintas.','days',null,100),
 ('disciplina','Disciplina de acero','rare','Registra sesiones válidas en 50 fechas distintas.','days',null,50),
 ('imparable','Imparable','legendary','Registra sesiones válidas en 150 fechas distintas.','days',null,150),
 ('arquitecto','Arquitecto de su progreso','rare','Clasifica seis ejercicios distintos.','exercises',null,6),
 ('coleccionista','Coleccionista de récords','epic','Consigue récords en 25 combinaciones distintas de ejercicio y tipo.','records',null,25),
 ('rompedor','Rompedor de límites','epic','Mejora un 20 % entre la primera y la mejor de al menos tres fechas comparables.','improvement',null,20),
 ('tecnica','Maestro de la técnica','uncommon','Escribe notas de entrenamiento en diez fechas distintas. Título de juego, sin evaluación técnica.','notes-days',null,10),
 ('regreso','El regreso del titán','legendary','Registra otra sesión válida tras una pausa de al menos 30 días.','return',null,30);
commit;

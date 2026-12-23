// Reference only. ARCbot, 2026-12-22, AIL plan abbreviation list-Searchable.pdf.
// https://notebook.google.com/notebook/03ae5821-f410-4175-9874-533ffb12d8b4
// Do not use this reading aid to classify coverage or infer a current smoking status.
export const arcNotes=new Map<string,{meaning:string,cite:string,kind:'row'|'family'|'unresolved'}>();
function note(code:string,meaning:string,ref:string,kind:'row'|'family'|'unresolved'='row'){
  arcNotes.set(code,{meaning,cite:'ARCbot · AIL plan abbreviation list · '+ref,kind});
}
note('LLPU65MS','Life paid up at 65 · male smoker. The leading L marks the 2016 rate schedule.','22000 · 1 223 30');
note('LLPU65FS','Life paid up at 65 · female smoker. The leading L marks the 2016 rate schedule.','22000 · 1 223 70');
note('LPU65MS','Life paid up at 65 · male smoker.','22000 · 1 223 00');
note('MLPU65M','Life paid up at 65 · male. Check form.','ARC plan list · 1 616 00 · 17000','family');
note('LPU80','Life paid up at 80. Check form.','10002 · 1 660 03 · description missing','family');
note('MWLRM','Regular whole life · male.','15000 · 1 620 15');
note('MWLRF','Regular whole life · female.','15000 · 1 620 55');
note('YWLRF','Regular whole life · female.','15000 · 1 620 65');
note('MWLPF','Preferred whole life · female.','15000 · 1 621 55');
note('MWLEMS','Executive whole life · male smoker.','15000 · 1 622 15');
note('RCNM1A3','Florida age-graded cancer coverage · one adult.','CNMR82 · C 552 55');
note('RCNM2A3','Florida age-graded cancer coverage · two adults.','CNMR82 · C 552 56');
note('H30M','Hospital indemnity.','H30000 · H 576 01');
note('H34MFL3','Florida hospital indemnity.','H34000 · H 420 11');
note('WA70M','Worksite accidental death and dismemberment (AD&D). Check form.','F 584 31 · overlapping rows','family');
arcNotes.set('B2000',{meaning:'Special accidental death benefit rider. No matching row in the AIL list. Check form.',cite:'Agency guidance · no AIL list row',kind:'family'});
const suffix:Record<string,string>={MN:'male non-smoker',FN:'female non-smoker',MS:'male smoker',FS:'female smoker'};
for(const key of ['MS','MN','FN']){
  for(const base of ['WLS','RWLS'])note(base+key,'Select Life · '+suffix[key]+'. Coverage classification awaits approval.','21000 · 1 227 series, pp. 31–32');
}
function variants(codes:string,product:string,ref:string){
  for(const code of codes.split(' '))note(code,product+' family · '+suffix[code.slice(-2)]+'. Variation unconfirmed. Check the form.',ref+' · base only','family');
}
variants('3LPU65MN 4LPU65MN 3LPU65FN SLPU65FN','Life paid up at 65','22000');
variants('SRWL3MN SRWL4MN SRWL7MN SRWL3MS SRWL7MS SRWL3FN SRWL4FN SRWL7FN SRWL3FS SRWL7FS','Senior whole life','21000');
note('SRGWL4FN','Senior graded whole life · female non-smoker. Approved for whole life face totals. Check the issued schedule for the amount payable during grading.','Agency approval · 28000 family only','family');
variants('SRGWL3MN','Senior graded whole life','28000');
variants('STRC10MS STRC10MN STRC10FS','10-year renewable and convertible term','TRC10 · 61000');
for(const code of ['INC AEJ','RECOUP'])note(code,'No confirmed plan meaning. Check the policy form.','no exact plan row found','unresolved');

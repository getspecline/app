// Source screen number, state label, reader takeaway and focus rectangle in original pixels.
module.exports={
 roles:['Role editor',[
   [5,'Review','The owner sees the added permission and who gains it before saving.',[367,260,706,380]],
   [3,'Permissions','Each group shows enabled actions and whether they apply per account.',[300,201,1100,347]],
   [4,'Mobile','The same permission groups remain available on a narrow screen.',[0,214,390,452]],
   [6,'Admin','The Admin role is locked. Its permission switches cannot be changed.',[300,76,1100,492]]
 ]],
 assignments:['Roles and accounts',[
   [7,'Member','Set account scope independently for each role. The checklist includes bank and linked accounts.',[299,340,566,379]],
   [8,'Mobile','Each role keeps its own scope and granted actions on mobile.',[0,451,390,420]],
   [10,'Invitation','Set the initial role and accounts before sending the invitation.',[505,390,710,375]],
   [9,'Owner','The owner’s Admin role covers all accounts and cannot be edited.',[292,64,776,437]]
 ]],
 visibility:['Account access',[
   [11,'Visible · restricted','Transfer is disabled. The explanation is available on focus.',[1050,38,390,180]],
   [13,'Hidden','The same not-found state is used for hidden and missing accounts.',[623,33,476,223]],
   [12,'Mobile','Transfer stays disabled on mobile. Deposit remains available.',[0,0,390,344]]
 ]],
 team:['User management',[
   [0,'Team','Compare members, their assigned roles and the accounts those roles cover.',[306,277,1103,374]],
   [1,'Mobile','Roles and account coverage sit below each name.',[0,235,390,568]],
   [2,'Roles','Compare permission counts and see how many people hold each role.',[306,240,1103,365]]
 ]]
}

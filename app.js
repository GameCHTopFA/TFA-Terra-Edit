const TABS={character:["ตัวละคร","ข้อมูลพื้นฐาน รูปลักษณ์ และค่าสถานะ"],inventory:["Inventory","กระเป๋าหลัก เงิน และกระสุน"],equipment:["Equipment","ชุดเกราะ เครื่องประดับ และอุปกรณ์เสริม"],banks:["Storage","คลังเก็บของ"],buffs:["Buffs","สถานะและระยะเวลาของบัฟ"],spawn:["Spawn points","จุดเกิดที่บันทึกไว้"]};
const panel=document.getElementById("panel"), welcome=document.getElementById("welcome"), editor=document.getElementById("editor");
const input=document.getElementById("fileInput"), saveBtn=document.getElementById("saveBtn"), status=document.getElementById("statusText");
const notice=document.getElementById("notice"), canvas=document.getElementById("playerCanvas"), ctx=canvas.getContext("2d");
const uiApp=document.querySelector(".app");
const uiMain=document.querySelector("main");
const UI_REFERENCE_WIDTH=1069;
const UI_REFERENCE_HEIGHT=768;
const UI_MAX_SCALE=1.15;
let uniformUIScale=1;
function updateUniformUIScale(){
 const viewportWidth=Math.max(1,document.documentElement.clientWidth||window.innerWidth||UI_REFERENCE_WIDTH);
 const viewportHeight=Math.max(1,document.documentElement.clientHeight||window.innerHeight||UI_REFERENCE_HEIGHT);
 const viewportWidthScale=viewportWidth/UI_REFERENCE_WIDTH;
 const mainStyle=uiMain?getComputedStyle(uiMain):null;
 const mainPadding=mainStyle?((parseFloat(mainStyle.paddingLeft)||0)+(parseFloat(mainStyle.paddingRight)||0)):0;
 const availableContentWidth=uiMain?Math.max(1,uiMain.clientWidth-mainPadding):viewportWidth;
 const contentWidthScale=availableContentWidth/UI_REFERENCE_WIDTH;
 const fittedScale=Math.min(contentWidthScale,viewportHeight/UI_REFERENCE_HEIGHT,UI_MAX_SCALE);
 uniformUIScale=fittedScale;
 if(!Number.isFinite(uniformUIScale)||uniformUIScale<=0)uniformUIScale=1;
 document.documentElement.style.setProperty("--ui-scale",String(uniformUIScale));
 document.documentElement.style.setProperty("--ui-content-scale",String(uniformUIScale));
 document.documentElement.style.setProperty("--ui-vw-scale",String(viewportWidthScale));
 if(uiApp){
  uiApp.style.zoom="1";
  uiApp.style.width="100%";
  uiApp.style.minWidth="0";
  uiApp.style.maxWidth="100%";
  uiApp.style.marginLeft="0";
  uiApp.style.marginRight="0";
 }
}
updateUniformUIScale();
function refreshUniformUIScaleAfterResize(){updateUniformUIScale();requestAnimationFrame(()=>requestAnimationFrame(updateUniformUIScale));}
window.addEventListener("resize",refreshUniformUIScaleAfterResize,{passive:true});
let player=null, activeTab="character", activeProfileTab="profile", activeBank="PiggyBank", selection={group:"Inventory",index:-1};
let activeLoadoutIndex=0,loadoutBaseArmor=null,loadoutBaseDye=null,equipmentLoadoutsAvailable=false;
let pendingSpawnerItemId=0,pendingInventoryCount=1,inventoryCountDraftSlotIndex=-1;let inventoryStackDraftSlotIndex=-1,inventoryStackDraftCount=1;let inventorySearchQuery="";
let storageStackDraftSlotGroup="",storageStackDraftSlotIndex=-1,storageStackDraftCount=1,storagePendingStackCount=1;
let slotPrefixDraftGroup="",slotPrefixDraftIndex=-1,slotPrefixDraftItemId=-1,slotPrefixDraftValue=0;
let inventoryItemCategory="all";let inventoryFilteredResults=[];let inventoryCategoryExpanded = new Set();
let inventoryCategoryIndex=null,inventoryCategoryCounts=null,inventoryCategoryIconIds=null;
let inventoryTerrasavrTree=[],inventoryTerrasavrLeaves=[],inventoryTerrasavrNodeById=new Map(),inventoryPrimaryCategoryById=new Map();
let inventoryRenderedCount=0;
let inventorySpawnerScrollTop=0,inventorySpawnerScrollProgress=0,inventorySpawnerViewportHeight=0,inventorySpawnerRestoring=false,inventorySpawnerCurrentPage=1,inventorySpawnerFilterKey="",inventoryCategoryScrollTop=0;
const INVENTORY_RESULT_BATCH_SIZE=50;
let showEquipmentInPreview=false;
const wingFrameBoundsCache=new Map(),wingGlowCanvasCache=new Map();
let fileName="", fileBytes=null, fileSize=0, dirty=false, busy=false, wasmReady=false, fileSaveHandle=null, pendingFileSaveHandle=null, items=[], byId=new Map(), textureCache=new Map(), renderSeq=0, zoom=1, previewZoomManual=false;
let profileZoomResizeBound=false;
const GROUPS={Inventory:["Inventory",true],Armor:["Armor / Vanity",false],Dye:["Equipment dyes",false],MiscEquip:["Misc equipment",false],MiscDye:["Misc dyes",false],PiggyBank:["Piggy Bank",true],Safe:["Safe",true],DefendersForge:["Defender's Forge",true],VoidVault:["Void Vault",true]};
function cloneLoadoutItems(slots){return Array.isArray(slots)?slots.map(item=>item?{...item}:null):[];}
function initEquipmentLoadouts(){
 equipmentLoadoutsAvailable=Array.isArray(player?.SavedLoadouts)&&player.SavedLoadouts.length===2;
 activeLoadoutIndex=equipmentLoadoutsAvailable?Math.max(0,Math.min(2,Math.trunc(Number(player?.CurrentLoadout)||0))):0;
 loadoutBaseArmor=cloneLoadoutItems(player?.Armor);
 loadoutBaseDye=cloneLoadoutItems(player?.Dye);
 if(equipmentLoadoutsAvailable&&activeLoadoutIndex>0)applySavedLoadoutToEquipment(activeLoadoutIndex);
}
function applySavedLoadoutToEquipment(index){
 const saved=player?.SavedLoadouts?.[index-1];
 if(!saved)return;
 player.Armor=[...cloneLoadoutItems(saved.Armor),...cloneLoadoutItems(saved.Vanity)];
 player.Dye=cloneLoadoutItems(saved.Dye);
}
function storeActiveEquipmentLoadout(){
 if(!player)return;
 if(activeLoadoutIndex===0){
  loadoutBaseArmor=cloneLoadoutItems(player.Armor);
  loadoutBaseDye=cloneLoadoutItems(player.Dye);
  return;
 }
 const saved=player.SavedLoadouts?.[activeLoadoutIndex-1];
 if(!saved)return;
 saved.Armor=cloneLoadoutItems(player.Armor.slice(0,10));
 saved.Vanity=cloneLoadoutItems(player.Armor.slice(10,20));
 saved.Dye=cloneLoadoutItems(player.Dye);
}
function switchEquipmentLoadout(index){
 if(!player||!equipmentLoadoutsAvailable||!Number.isInteger(index)||index<0||index>2||index===activeLoadoutIndex)return;
 storeActiveEquipmentLoadout();
 activeLoadoutIndex=index;
 if(index===0){
  player.Armor=cloneLoadoutItems(loadoutBaseArmor);
  player.Dye=cloneLoadoutItems(loadoutBaseDye);
 }else applySavedLoadoutToEquipment(index);
 player.CurrentLoadout=index;
 dirty=true;
 renderEquipment(inventorySearchQuery);
 updateStatus();
}
function buildPlayerForExport(){
 if(!equipmentLoadoutsAvailable)return {...player,Armor:cloneLoadoutItems(player.Armor),Dye:cloneLoadoutItems(player.Dye)};
 storeActiveEquipmentLoadout();
 return {...player,
  Armor:cloneLoadoutItems(loadoutBaseArmor),
  Dye:cloneLoadoutItems(loadoutBaseDye),
  SavedLoadouts:player.SavedLoadouts.map(loadout=>({...loadout,
   Armor:cloneLoadoutItems(loadout.Armor),Vanity:cloneLoadoutItems(loadout.Vanity),Dye:cloneLoadoutItems(loadout.Dye),
   HideVisuals:Array.isArray(loadout.HideVisuals)?[...loadout.HideVisuals]:[]
  })),
  CurrentLoadout:activeLoadoutIndex
 };
}
function esc(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}

let appSelectDropdownSequence=0,appSelectObserver=null,appSelectScanPending=false;
function appSelectChevronHTML(){return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 9l6 6 6-6"/></svg>';}
let activeAppSelectWrapper=null;
function closeAppSelectDropdowns(except=null){
 const wrappers=new Set(document.querySelectorAll(".app-select-dropdown.is-open"));
 if(activeAppSelectWrapper)wrappers.add(activeAppSelectWrapper);
 wrappers.forEach(wrapper=>{
  if(wrapper===except)return;
  wrapper.classList.remove("is-open");
  if(wrapper._appSelectAnchorFrame)cancelAnimationFrame(wrapper._appSelectAnchorFrame);
  wrapper._appSelectAnchorFrame=0;
  delete wrapper.dataset.appSelectPlacement;
  delete wrapper.dataset.appSelectMenuHeight;
  wrapper.querySelector(".app-select-trigger")?.setAttribute("aria-expanded","false");
  const menu=wrapper._appSelectMenu||wrapper.querySelector(".app-select-menu");
  if(menu){
   menu.classList.remove("is-portal-open");
   ["position","display","top","left","right","bottom","width","min-width","max-width","max-height","z-index"].forEach(property=>menu.style.removeProperty(property));
   if(wrapper.isConnected)wrapper.appendChild(menu);
   else menu.remove();
  }
  if(activeAppSelectWrapper===wrapper)activeAppSelectWrapper=null;
 });
}
function positionAppSelectMenu(wrapper){
 const trigger=wrapper?.querySelector(".app-select-trigger");
 const menu=wrapper?._appSelectMenu||wrapper?.querySelector(".app-select-menu");
 if(!trigger||!menu||!wrapper.classList.contains("is-open"))return;
 const rect=trigger.getBoundingClientRect();
 const viewportWidth=document.documentElement.clientWidth||window.innerWidth;
 const viewportHeight=window.innerHeight;
 const margin=12,gap=7,minMenuHeight=64;
 const maxWidth=Math.max(140,Math.min(420,viewportWidth-margin*2));
 const width=Math.min(maxWidth,Math.max(rect.width,Math.min(190,maxWidth)));
 const left=Math.max(margin,Math.min(rect.left,viewportWidth-width-margin));
 const maxHeight=Math.max(80,Math.min(240,viewportHeight-margin*2));
 menu.style.setProperty("position","fixed","important");
 menu.style.setProperty("display","grid","important");
 menu.style.setProperty("left",left+"px","important");
 menu.style.setProperty("right","auto","important");
 menu.style.setProperty("width",width+"px","important");
 menu.style.setProperty("min-width",Math.min(rect.width,width)+"px","important");
 menu.style.setProperty("max-width",maxWidth+"px","important");
 menu.style.setProperty("z-index","99999","important");
 const contentHeight=menu.scrollHeight;
 const below=Math.max(0,viewportHeight-rect.bottom-margin-gap);
 const above=Math.max(0,rect.top-margin-gap);
 let placement=wrapper.dataset.appSelectPlacement;
 let desiredHeight=Number(wrapper.dataset.appSelectMenuHeight)||0;
 if(!placement){
  desiredHeight=Math.min(contentHeight,maxHeight);
  placement=below>=desiredHeight||below>=above?"below":"above";
  wrapper.dataset.appSelectPlacement=placement;
  wrapper.dataset.appSelectMenuHeight=String(desiredHeight);
 }
 const available=placement==="above"?above:below;
 if(rect.bottom<=margin||rect.top>=viewportHeight-margin||available<minMenuHeight){
  closeAppSelectDropdowns();
  return;
 }
 const visibleHeight=Math.max(minMenuHeight,Math.min(desiredHeight,available));
 menu.style.setProperty("max-height",visibleHeight+"px","important");
 const top=placement==="above"?rect.top-visibleHeight-gap:rect.bottom+gap;
 menu.style.setProperty("top",top+"px","important");
}
function startAppSelectAnchorTracking(wrapper){
 if(!wrapper)return;
 if(wrapper._appSelectAnchorFrame)cancelAnimationFrame(wrapper._appSelectAnchorFrame);
 const track=()=>{
  if(activeAppSelectWrapper!==wrapper||!wrapper.isConnected||!wrapper.classList.contains("is-open")){
   wrapper._appSelectAnchorFrame=0;
   return;
  }
  positionAppSelectMenu(wrapper);
  wrapper._appSelectAnchorFrame=requestAnimationFrame(track);
 };
 wrapper._appSelectAnchorFrame=requestAnimationFrame(track);
}
function syncAppSelectDropdown(select){
 if(!select)return;
 const wrapper=select.parentElement?.classList.contains("app-select-dropdown")?select.parentElement:null;
 if(!wrapper)return;
 const trigger=wrapper.querySelector(".app-select-trigger");
 const valueNode=wrapper.querySelector(".app-select-value");
 const selected=select.options[select.selectedIndex]||null;
 if(valueNode){
  valueNode.textContent=selected?selected.textContent.trim():"Select…";
  let color=selected?.style?.color||"";
  if(select.classList.contains("team-select"))color=({0:"#FFFFFF",1:"#FF0000",2:"#00FF00",3:"#0000FF",4:"#FFFF00",5:"#FF00FF"})[String(select.value)]||color;
  valueNode.style.color=color;
 }
 if(trigger){
  trigger.disabled=!!select.disabled;
  trigger.title=select.title||select.getAttribute("aria-label")||"";
  trigger.setAttribute("aria-label",select.getAttribute("aria-label")||selected?.textContent.trim()||"Select option");
  if(select.disabled){wrapper.classList.add("is-disabled");closeAppSelectDropdowns();}
  else wrapper.classList.remove("is-disabled");
 }
 if(select.classList.contains("team-select"))wrapper.dataset.team=select.dataset.team||String(select.value);
 (wrapper._appSelectMenu||wrapper.querySelector(".app-select-menu"))?.querySelectorAll(".app-select-option").forEach(option=>{
  const optionNode=Array.from(select.options).find(item=>item.value===option.dataset.appSelectValue);
  const isSelected=!!optionNode&&optionNode===selected;
  option.classList.toggle("selected",isSelected);
  option.setAttribute("aria-selected",String(isSelected));
  if(optionNode&&option.textContent!==optionNode.textContent.trim())option.textContent=optionNode.textContent.trim();
  if(optionNode?.style?.color)option.style.color=optionNode.style.color;
  else if(select.classList.contains("team-select"))option.style.color=({0:"#FFFFFF",1:"#FF0000",2:"#00FF00",3:"#0000FF",4:"#FFFF00",5:"#FF00FF"})[option.dataset.appSelectValue]||"";
 });
}
function buildAppSelectDropdown(select){
 if(!select||select.classList.contains("difficulty-select")||select.classList.contains("app-select-native")||!select.isConnected)return;
 const nativeStyle=getComputedStyle(select);
 const wrapper=document.createElement("div");
 wrapper.className="app-select-dropdown";
 if(select.classList.contains("team-select"))wrapper.classList.add("app-select-team");
 if(select.classList.contains("prefix-id-select"))wrapper.classList.add("app-select-prefix");
 if(select.classList.contains("voice-variant-select"))wrapper.classList.add("app-select-voice");
 if(select.id==="webLanguage"||select.id==="webTheme")wrapper.classList.add("app-select-web-setting");
 wrapper.style.setProperty("--app-select-height",nativeStyle.height||"33px");
 const nativeParent=select.parentNode;
 nativeParent.insertBefore(wrapper,select);
 wrapper.appendChild(select);
 select.classList.add("app-select-native");
 select.setAttribute("aria-hidden","true");
 select.tabIndex=-1;

 const trigger=document.createElement("button");
 trigger.type="button";
 trigger.className="app-select-trigger";
 trigger.id=select.id?select.id+"AppDropdownTrigger":"appSelectTrigger"+(++appSelectDropdownSequence);
 trigger.setAttribute("aria-haspopup","listbox");
 trigger.setAttribute("aria-expanded","false");
 const label=select.getAttribute("aria-label")||Array.from(document.querySelectorAll("label[for]")).find(item=>item.htmlFor===select.id)?.textContent.trim()||"Select option";
 trigger.setAttribute("aria-label",label);
 const value=document.createElement("span");
 value.className="app-select-value";
 const arrow=document.createElement("span");
 arrow.className="app-select-arrow";
 arrow.setAttribute("aria-hidden","true");
 arrow.innerHTML=appSelectChevronHTML();
 trigger.append(value,arrow);

 const menu=document.createElement("div");
 menu.className="app-select-menu";
 menu.id=trigger.id+"Menu";
 menu.setAttribute("role","listbox");
 menu.setAttribute("aria-label",label);
 trigger.setAttribute("aria-controls",menu.id);

 const appendOption=(option,groupDisabled=false)=>{
  const button=document.createElement("button");
  button.type="button";
  button.className="app-select-option";
  button.setAttribute("role","option");
  button.dataset.appSelectValue=option.value;
  button.textContent=option.textContent.trim();
  button.disabled=!!(option.disabled||groupDisabled||select.disabled);
  if(option.style.color)button.style.color=option.style.color;
  menu.appendChild(button);
 };
 Array.from(select.children).forEach(child=>{
  if(child.tagName==="OPTGROUP"){
   const heading=document.createElement("div");
   heading.className="app-select-group-label";
   heading.textContent=child.label;
   menu.appendChild(heading);
   Array.from(child.children).filter(option=>option.tagName==="OPTION").forEach(option=>appendOption(option,child.disabled));
  }else if(child.tagName==="OPTION")appendOption(child);
 });
 wrapper.append(trigger,menu);

 wrapper._appSelectMenu=menu;
 const openMenu=()=>{
  if(select.disabled)return;
  if(typeof closeCharacterGalleryDropdowns==="function")closeCharacterGalleryDropdowns();
  closeAppSelectDropdowns();
  wrapper.classList.add("is-open");
  trigger.setAttribute("aria-expanded","true");
  activeAppSelectWrapper=wrapper;
  menu.classList.add("is-portal-open");
  document.body.appendChild(menu);
  positionAppSelectMenu(wrapper);
  startAppSelectAnchorTracking(wrapper);
 };
 trigger.addEventListener("click",event=>{
  event.preventDefault();
  event.stopPropagation();
  if(wrapper.classList.contains("is-open"))closeAppSelectDropdowns();
  else openMenu();
 });
 menu.addEventListener("click",event=>{
  const optionButton=event.target.closest(".app-select-option");
  if(!optionButton||optionButton.disabled)return;
  event.preventDefault();
  event.stopPropagation();
  const nextValue=optionButton.dataset.appSelectValue;
  if(select.value!==nextValue){
   select.value=nextValue;
   select.dispatchEvent(new Event("input",{bubbles:true}));
   select.dispatchEvent(new Event("change",{bubbles:true}));
  }
  syncAppSelectDropdown(select);
  closeAppSelectDropdowns();
  trigger.focus({preventScroll:true});
 });
 const moveOption=(direction)=>{
  const options=Array.from(menu.querySelectorAll(".app-select-option:not(:disabled)"));
  if(!options.length)return;
  const current=options.indexOf(document.activeElement);
  const next=current<0?Math.max(0,options.findIndex(option=>option.dataset.appSelectValue===select.value)):Math.max(0,Math.min(options.length-1,current+direction));
  options[next].focus();
 };
 trigger.addEventListener("keydown",event=>{
  if(["ArrowDown","ArrowUp","Enter"," "].includes(event.key)){
   event.preventDefault();
   if(!wrapper.classList.contains("is-open"))openMenu();
   if(event.key==="ArrowUp")moveOption(-1);
   else moveOption(1);
  }else if(event.key==="Escape")closeAppSelectDropdowns();
 });
 menu.addEventListener("keydown",event=>{
  if(event.key==="ArrowDown"||event.key==="ArrowUp"){event.preventDefault();moveOption(event.key==="ArrowDown"?1:-1);}
  else if(event.key==="Home"||event.key==="End"){
   event.preventDefault();
   const options=Array.from(menu.querySelectorAll(".app-select-option:not(:disabled)"));
   (event.key==="Home"?options[0]:options[options.length-1])?.focus();
  }else if(event.key==="Escape"){
   event.preventDefault();
   closeAppSelectDropdowns();
   trigger.focus({preventScroll:true});
  }
 });
 wrapper.addEventListener("focusout",()=>requestAnimationFrame(()=>{
  if(!wrapper.contains(document.activeElement)&&!menu.contains(document.activeElement))closeAppSelectDropdowns();
 }));
 select.addEventListener("input",()=>syncAppSelectDropdown(select));
 select.addEventListener("change",()=>syncAppSelectDropdown(select));

 const bindLabel=labelElement=>{
  if(!labelElement||labelElement.dataset.appSelectLabelBound==="1")return;
  labelElement.dataset.appSelectLabelBound="1";
  labelElement.addEventListener("click",event=>{
   if(event.target.closest(".app-select-dropdown"))return;
   const currentId=labelElement.htmlFor||labelElement.dataset.appSelectTarget;
   const currentSelect=currentId?document.getElementById(currentId):labelElement.querySelector(".app-select-dropdown .app-select-native");
   const currentTrigger=currentSelect?.parentElement?.querySelector(".app-select-trigger");
   if(currentTrigger&&!currentTrigger.disabled){event.preventDefault();event.stopPropagation();currentTrigger.click();}
  });
 };
 const wrappingLabel=wrapper.closest("label");
 if(wrappingLabel){wrappingLabel.dataset.appSelectTarget=select.id||"";bindLabel(wrappingLabel);}
 if(select.id)Array.from(document.querySelectorAll("label[for]")).filter(item=>item.htmlFor===select.id).forEach(bindLabel);
 syncAppSelectDropdown(select);
}
function enhanceAllAppSelects(){
 document.querySelectorAll("select:not(.difficulty-select):not(.app-select-native)").forEach(buildAppSelectDropdown);
 document.querySelectorAll("select.app-select-native").forEach(syncAppSelectDropdown);
}
function scheduleAppSelectEnhancement(){
 if(appSelectScanPending)return;
 appSelectScanPending=true;
 requestAnimationFrame(()=>{
  appSelectScanPending=false;
  enhanceAllAppSelects();
 });
}
function ensureAppSelectObserver(){
 if(appSelectObserver||!document.body)return;
 appSelectObserver=new MutationObserver(records=>{
  if(activeAppSelectWrapper&&!activeAppSelectWrapper.isConnected)closeAppSelectDropdowns();
  const hasNewSelect=records.some(record=>Array.from(record.addedNodes).some(node=>{
   if(node.nodeType!==1)return false;
   return (node.matches&&node.matches("select:not(.difficulty-select):not(.app-select-native)"))||!!node.querySelector?.("select:not(.difficulty-select):not(.app-select-native)");
  }));
  if(hasNewSelect)scheduleAppSelectEnhancement();
 });
 appSelectObserver.observe(document.body,{childList:true,subtree:true});
}
document.addEventListener("click",event=>{
 const target=event.target instanceof Element?event.target:event.target?.parentElement;
 if(!target?.closest(".app-select-dropdown,.app-select-menu.is-portal-open"))closeAppSelectDropdowns();
});
window.addEventListener("resize",()=>{
 if(activeAppSelectWrapper?.isConnected)positionAppSelectMenu(activeAppSelectWrapper);
},{passive:true});
window.addEventListener("scroll",event=>{
 const wrapper=activeAppSelectWrapper;
 if(!wrapper?.isConnected)return;
 const menu=wrapper._appSelectMenu;
 if(event.target===menu)return;
 // Re-anchor synchronously during every scroll event so the menu never trails behind its trigger.
 positionAppSelectMenu(wrapper);
},{passive:true,capture:true});

function note(msg,type){notice.dataset.rawMessage=String(msg??"");notice.textContent=typeof translateWebText==="function"?translateWebText(notice.dataset.rawMessage):notice.dataset.rawMessage;notice.className="notice "+(type||"info");}
function clearNote(){delete notice.dataset.rawMessage;notice.textContent="";notice.className="notice hidden";}
function dbName(id){return id?((byId.get(Number(id))||{}).name||("Unknown item #"+id)):"Empty";}
function maxStackForItem(id){const itemId=Number(id)||0;if(itemId===1922)return 1;if(itemId===71||itemId===72||itemId===73)return 100;return 9999;}

const TERRARIA_PREFIXES=[{"id":1,"name":"Large"},{"id":2,"name":"Massive"},{"id":3,"name":"Dangerous"},{"id":4,"name":"Savage"},{"id":5,"name":"Sharp"},{"id":6,"name":"Pointy"},{"id":7,"name":"Tiny"},{"id":8,"name":"Terrible"},{"id":9,"name":"Small"},{"id":10,"name":"Dull"},{"id":11,"name":"Unhappy"},{"id":12,"name":"Bulky"},{"id":13,"name":"Shameful"},{"id":14,"name":"Heavy"},{"id":15,"name":"Light"},{"id":16,"name":"Sighted"},{"id":17,"name":"Rapid"},{"id":18,"name":"Hasty (Ranged weapons)"},{"id":19,"name":"Intimidating"},{"id":20,"name":"Deadly (Ranged weapons)"},{"id":21,"name":"Staunch"},{"id":22,"name":"Awful"},{"id":23,"name":"Lethargic"},{"id":24,"name":"Awkward"},{"id":25,"name":"Powerful"},{"id":26,"name":"Mystic"},{"id":27,"name":"Adept"},{"id":28,"name":"Masterful"},{"id":29,"name":"Inept"},{"id":30,"name":"Ignorant"},{"id":31,"name":"Deranged"},{"id":32,"name":"Intense"},{"id":33,"name":"Taboo"},{"id":34,"name":"Celestial"},{"id":35,"name":"Furious"},{"id":36,"name":"Keen"},{"id":37,"name":"Superior"},{"id":38,"name":"Forceful"},{"id":39,"name":"Broken"},{"id":40,"name":"Damaged"},{"id":41,"name":"Shoddy"},{"id":42,"name":"Quick (Common)"},{"id":43,"name":"Deadly (Common)"},{"id":44,"name":"Agile"},{"id":45,"name":"Nimble"},{"id":46,"name":"Murderous"},{"id":47,"name":"Slow"},{"id":48,"name":"Sluggish"},{"id":49,"name":"Lazy"},{"id":50,"name":"Annoying"},{"id":51,"name":"Nasty"},{"id":52,"name":"Manic"},{"id":53,"name":"Hurtful"},{"id":54,"name":"Strong"},{"id":55,"name":"Unpleasant"},{"id":56,"name":"Weak"},{"id":57,"name":"Ruthless"},{"id":58,"name":"Frenzying"},{"id":59,"name":"Godly"},{"id":60,"name":"Demonic"},{"id":61,"name":"Zealous"},{"id":62,"name":"Hard"},{"id":63,"name":"Guarding"},{"id":64,"name":"Armored"},{"id":65,"name":"Warding"},{"id":66,"name":"Arcane"},{"id":67,"name":"Precise"},{"id":68,"name":"Lucky"},{"id":69,"name":"Jagged"},{"id":70,"name":"Spiked"},{"id":71,"name":"Angry"},{"id":72,"name":"Menacing"},{"id":73,"name":"Brisk"},{"id":74,"name":"Fleeting"},{"id":75,"name":"Hasty (Accessories)"},{"id":76,"name":"Quick (Accessories)"},{"id":77,"name":"Wild"},{"id":78,"name":"Rash"},{"id":79,"name":"Intrepid"},{"id":80,"name":"Violent"},{"id":81,"name":"Legendary (Melee weapons)"},{"id":82,"name":"Unreal"},{"id":83,"name":"Mythical"},{"id":84,"name":"Legendary (Terrarian variant)"},{"id":85,"name":"Fabled"},{"id":86,"name":"Loyal"},{"id":87,"name":"Worthy"},{"id":88,"name":"Focused"},{"id":89,"name":"Patient"},{"id":90,"name":"Rabid"},{"id":91,"name":"Ill-Tempered"},{"id":92,"name":"Petty"},{"id":93,"name":"Feeble"},{"id":94,"name":"Skittish"},{"id":95,"name":"Eager"},{"id":96,"name":"Ballistic"},{"id":97,"name":"Scraggling"}];
const TERRARIA_PREFIX_BY_ID=new Map(TERRARIA_PREFIXES.map(prefix=>[prefix.id,prefix]));
const PREFIX_COMMON_IDS=[42,43,44,45,46,47,48,49,50,51];
const PREFIX_UNIVERSAL_IDS=[36,37,38,39,40,41,53,54,55,56,57,59,60,61];
const PREFIX_GROUPS={
 sword:{label:"Swords / Tools / Whips",ids:[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,81,...PREFIX_COMMON_IDS,...PREFIX_UNIVERSAL_IDS]},
 ranged:{label:"Guns / Bows",ids:[16,17,18,19,20,21,22,23,24,25,58,82,...PREFIX_COMMON_IDS,...PREFIX_UNIVERSAL_IDS]},
 magic:{label:"Magic Weapons",ids:[26,27,28,29,30,31,32,33,34,35,52,83,...PREFIX_COMMON_IDS,...PREFIX_UNIVERSAL_IDS]},
 summon:{label:"Summon Weapons",ids:[85,86,87,88,89,90,91,92,93,94,95,96,97,38,39,40,41,53,54,55,56,57]},
 special:{label:"Universal (Special Melee)",ids:PREFIX_UNIVERSAL_IDS},
 accessory:{label:"Accessories",ids:[62,63,64,65,66,67,68,69,70,71,72,73,74,75,76,77,78,79,80]},
 terrarian:{label:"Terrarian",ids:[84,...PREFIX_UNIVERSAL_IDS]}
};
// Reforge quality scores use the 1.4.5 in-game value multipliers published in the Terraria.tools prefix tables.
// Scores are kept separate by item pool because the same modifier can have different value across weapon classes.
function prefixQualityMap(entries){return Object.freeze(Object.fromEntries(entries.map(([id,value])=>[id,value])));}
const PREFIX_QUALITY_VALUES=Object.freeze({
 melee:prefixQualityMap([[39,.56],[8,.63],[50,.68],[11,.73],[41,.77],[13,.79],[48,.80],[56,.80],[7,.82],[10,.85],[40,.85],[47,.85],[9,.90],[49,.92],[14,1.03],[15,1.03],[45,1.05],[36,1.06],[57,1.06],[12,1.08],[51,1.08],[6,1.10],[42,1.10],[53,1.10],[61,1.10],[1,1.12],[3,1.15],[5,1.15],[38,1.15],[54,1.15],[44,1.17],[2,1.18],[46,1.20],[43,1.21],[55,1.21],[60,1.26],[37,1.28],[4,1.33],[59,1.45],[81,1.76]]),
 ranged:prefixQualityMap([[39,.56],[50,.68],[22,.69],[24,.72],[41,.77],[23,.77],[48,.80],[56,.80],[47,.85],[40,.85],[49,.92],[58,.98],[45,1.05],[25,1.06],[36,1.06],[57,1.06],[51,1.08],[42,1.10],[53,1.10],[61,1.10],[38,1.15],[54,1.15],[16,1.17],[44,1.17],[46,1.20],[55,1.21],[19,1.21],[43,1.21],[60,1.26],[17,1.26],[18,1.26],[21,1.26],[37,1.28],[20,1.32],[59,1.45],[82,1.76]]),
 magic:prefixQualityMap([[39,.56],[50,.68],[30,.72],[41,.77],[48,.80],[56,.80],[31,.81],[40,.85],[47,.85],[29,.90],[49,.92],[32,.94],[45,1.05],[36,1.06],[57,1.06],[35,1.06],[51,1.08],[52,1.09],[33,1.09],[61,1.10],[42,1.10],[53,1.10],[38,1.15],[54,1.15],[27,1.15],[44,1.17],[34,1.20],[46,1.20],[55,1.21],[43,1.21],[60,1.26],[26,1.26],[37,1.28],[28,1.39],[59,1.45],[83,1.76]]),
 summon:prefixQualityMap([[39,.56],[92,.70],[93,.75],[94,.77],[41,.77],[56,.80],[40,.85],[90,.99],[89,1.04],[57,1.06],[91,1.09],[53,1.10],[38,1.15],[54,1.15],[96,1.15],[88,1.20],[55,1.21],[97,1.25],[87,1.29],[86,1.35],[95,1.38],[85,1.66]]),
 universal:prefixQualityMap([[39,.56],[41,.77],[56,.80],[40,.85],[36,1.06],[57,1.06],[61,1.10],[53,1.10],[54,1.15],[38,1.15],[55,1.21],[60,1.26],[37,1.28],[59,1.45]]),
 accessory:prefixQualityMap([[62,1.05],[69,1.05],[73,1.05],[77,1.05],[63,1.10],[67,1.10],[70,1.10],[74,1.10],[78,1.10],[64,1.15],[66,1.15],[71,1.15],[75,1.15],[79,1.15],[65,1.20],[68,1.20],[72,1.20],[76,1.20],[80,1.20]])
});
function prefixQualityValueForGroup(group,prefixId){
 const id=Math.trunc(Number(prefixId)||0);
 if(group===PREFIX_GROUPS.sword)return PREFIX_QUALITY_VALUES.melee[id]??0;
 if(group===PREFIX_GROUPS.ranged)return PREFIX_QUALITY_VALUES.ranged[id]??0;
 if(group===PREFIX_GROUPS.magic)return PREFIX_QUALITY_VALUES.magic[id]??0;
 if(group===PREFIX_GROUPS.summon)return PREFIX_QUALITY_VALUES.summon[id]??0;
 if(group===PREFIX_GROUPS.accessory)return PREFIX_QUALITY_VALUES.accessory[id]??0;
 if(group===PREFIX_GROUPS.terrarian)return id===84?1.76:(PREFIX_QUALITY_VALUES.universal[id]??0);
 if(group&&group.ids===PREFIX_UNIVERSAL_IDS)return PREFIX_QUALITY_VALUES.universal[id]??0;
 return 0;
}
const TERRARIA_WHIP_IDS=new Set([4672,4678,4679,4680,4911,4912,4913,4914,5074,5473,5474,5475,5476,5477,5478,5479,5480,5688]);
const TERRARIA_YOYO_IDS=new Set(Array.from({length:15},(_,i)=>3278+i));
const TERRARIA_SPECIAL_MELEE_IDS=new Set([162,163,220,389,561,1122,1259,1324,2424,1325,1569,3030,3054,3106]);
function prefixSpecialMeleeGroup(itemId,item,name){
 const id=Number(itemId),tags=Array.isArray(item.categoryTags)?item.categoryTags:[];
 if(TERRARIA_YOYO_IDS.has(id)||/\byoyo\b|\byo-yo\b/i.test(name))return {label:"Yoyos",ids:PREFIX_UNIVERSAL_IDS};
 if(/\b(?:boomerang|light disc|bananarang)\b/i.test(name))return {label:"Boomerangs",ids:PREFIX_UNIVERSAL_IDS};
 if(/\b(?:knife|knives)\b/i.test(name)||[1325,1569,3030,3054,3106].includes(id))return {label:"Knives",ids:PREFIX_UNIVERSAL_IDS};
 if(/\b(?:spear|trident|lance|glaive|naginata|partisan|pike|halberd|javelin)\b/i.test(name))return {label:"Spears",ids:PREFIX_UNIVERSAL_IDS};
 if(tags.includes("drills")||/\b(?:drill|chainsaw|jackhammer)\b/i.test(name))return {label:"Drills / Chainsaws",ids:PREFIX_UNIVERSAL_IDS};
 if(/\b(?:flail|mace|ball o' hurt|blue moon|sunfury|dao of pow|anchor|chain guillotine|drippler crippler)\b/i.test(name)||TERRARIA_SPECIAL_MELEE_IDS.has(id))return {label:"Flails / Maces",ids:PREFIX_UNIVERSAL_IDS};
 return null;
}
function prefixGroupsForItem(itemId){
 const id=Number(itemId),item=byId.get(id);if(!item)return [];
 const tags=Array.isArray(item.categoryTags)?item.categoryTags:[];
 const name=String(item.name||"");
 if(item.head!=null||item.body!=null||item.legs!=null||tags.some(tag=>["armor_head","armor_body","armor_legs"].includes(tag)))return [];
 if(tags.includes("ammo_all")||tags.includes("consumables_all"))return [];
 if(item.isAccessory===true){
  if(item.vanity===true||item.isVanity===true||item.faceSlot!=null||item.hairSlot!=null||/music box|voodoo doll/i.test(name))return [];
  return [PREFIX_GROUPS.accessory];
 }
 if(id===3389)return [PREFIX_GROUPS.terrarian];
 if(TERRARIA_WHIP_IDS.has(id)||/\bwhip\b/i.test(name))return [PREFIX_GROUPS.sword];
 if(tags.includes("class_summon"))return [PREFIX_GROUPS.summon];
 if(tags.includes("class_magic"))return [PREFIX_GROUPS.magic];
 if(tags.includes("class_ranged"))return [PREFIX_GROUPS.ranged];
 if(tags.includes("class_melee")){
  const special=prefixSpecialMeleeGroup(id,item,name);
  return [special||PREFIX_GROUPS.sword];
 }
 if(tags.includes("drills")||/\b(?:chainsaw|drill)\b/i.test(name))return [PREFIX_GROUPS.special];
 return [];
}
function itemCanHavePrefix(itemId){return prefixGroupsForItem(itemId).length>0;}
function itemAllowsPrefix(itemId,prefixId){
 const id=Math.trunc(Number(prefixId));
 const groups=prefixGroupsForItem(itemId);
 if(!Number.isInteger(id)||!groups.length)return false;
 return id===0||groups.some(group=>group.ids.includes(id));
}
const PREFIX_EFFECTS={
 1:[1,[["Size","+12%","good"]]],2:[1,[["Size","+18%","good"]]],3:[1,[["Damage","+5%","good"],["Critical chance","+2%","good"],["Size","+5%","good"]]],4:[2,[["Damage","+10%","good"],["Size","+10%","good"],["Knockback","+10%","good"]]],5:[1,[["Damage","+15%","good"]]],6:[1,[["Damage","+10%","good"]]],7:[-1,[["Size","-18%","bad"]]],8:[-2,[["Damage","-15%","bad"],["Size","-13%","bad"],["Knockback","-15%","bad"]]],9:[-1,[["Size","-10%","bad"]]],10:[-1,[["Damage","-15%","bad"]]],11:[-2,[["Speed","-10%","bad"],["Size","-10%","bad"],["Knockback","-10%","bad"]]],12:[1,[["Damage","+5%","good"],["Speed","-15%","bad"],["Size","+10%","good"],["Knockback","+10%","good"]]],13:[-2,[["Damage","-10%","bad"],["Size","+10%","good"],["Knockback","-20%","bad"]]],14:[0,[["Speed","-10%","bad"],["Knockback","+15%","good"]]],15:[0,[["Speed","+15%","good"],["Knockback","-10%","bad"]]],
 16:[1,[["Damage","+10%","good"],["Critical chance","+3%","good"]]],17:[2,[["Speed","+15%","good"],["Velocity","+10%","good"]]],18:[2,[["Speed","+10%","good"],["Velocity","+15%","good"]]],19:[2,[["Velocity","+5%","good"],["Knockback","+15%","good"]]],20:[2,[["Damage","+10%","good"],["Speed","+5%","good"],["Critical chance","+2%","good"],["Velocity","+5%","good"],["Knockback","+5%","good"]]],21:[2,[["Damage","+10%","good"],["Knockback","+15%","good"]]],22:[-2,[["Damage","-15%","bad"],["Velocity","-10%","bad"],["Knockback","-10%","bad"]]],23:[-2,[["Speed","-15%","bad"],["Velocity","-10%","bad"]]],24:[-2,[["Speed","-10%","bad"],["Knockback","-20%","bad"]]],25:[1,[["Damage","+15%","good"],["Speed","-10%","bad"],["Critical chance","+1%","good"]]],
 26:[2,[["Damage","+10%","good"],["Mana cost","-15%","good"]]],27:[1,[["Mana cost","-15%","good"]]],28:[2,[["Damage","+15%","good"],["Mana cost","-20%","good"],["Knockback","+5%","good"]]],29:[-1,[["Mana cost","+10%","bad"]]],30:[-2,[["Damage","-10%","bad"],["Mana cost","+20%","bad"]]],31:[-1,[["Damage","-10%","bad"],["Knockback","-10%","bad"]]],32:[-1,[["Damage","+10%","good"],["Mana cost","+15%","bad"]]],33:[1,[["Speed","+10%","good"],["Mana cost","+10%","bad"],["Knockback","+10%","good"]]],34:[1,[["Damage","+10%","good"],["Speed","-10%","bad"],["Mana cost","-10%","good"],["Knockback","+10%","good"]]],35:[1,[["Damage","+15%","good"],["Mana cost","+20%","bad"],["Knockback","+15%","good"]]],
 36:[1,[["Critical chance","+3%","good"]]],37:[2,[["Damage","+10%","good"],["Critical chance","+3%","good"],["Knockback","+10%","good"]]],38:[1,[["Knockback","+15%","good"]]],39:[-2,[["Damage","-30%","bad"],["Knockback","-20%","bad"]]],40:[-1,[["Damage","-15%","bad"]]],41:[-2,[["Damage","-10%","bad"],["Knockback","-15%","bad"]]],
 42:[1,[["Speed","+10%","good"]]],43:[2,[["Damage","+10%","good"],["Speed","+10%","good"]]],44:[1,[["Speed","+10%","good"],["Critical chance","+3%","good"]]],45:[1,[["Speed","+5%","good"]]],46:[2,[["Damage","+7%","good"],["Speed","+6%","good"],["Critical chance","+3%","good"]]],47:[-1,[["Speed","-15%","bad"]]],48:[-2,[["Speed","-20%","bad"]]],49:[-1,[["Speed","-8%","bad"]]],50:[-2,[["Damage","-20%","bad"],["Speed","-15%","bad"]]],51:[1,[["Damage","+5%","good"],["Speed","+10%","good"],["Critical chance","+2%","good"],["Knockback","-10%","bad"]]],
 52:[1,[["Damage","-10%","bad"],["Speed","+10%","good"],["Mana cost","-10%","good"]]],53:[1,[["Damage","+10%","good"]]],54:[1,[["Knockback","+15%","good"]]],55:[2,[["Damage","+5%","good"],["Knockback","+15%","good"]]],56:[-2,[["Knockback","-20%","bad"]]],57:[1,[["Damage","+18%","good"],["Knockback","-10%","bad"]]],58:[0,[["Damage","-15%","bad"],["Speed","+15%","good"]]],59:[2,[["Damage","+15%","good"],["Critical chance","+5%","good"],["Knockback","+15%","good"]]],60:[2,[["Damage","+15%","good"],["Critical chance","+5%","good"]]],61:[1,[["Critical chance","+5%","good"]]],
 62:[1,[["Defense","+1","good"]]],63:[1,[["Defense","+2","good"]]],64:[1,[["Defense","+3","good"]]],65:[2,[["Defense","+4","good"]]],66:[1,[["Maximum mana","+20","good"]]],67:[1,[["Critical chance","+2%","good"]]],68:[2,[["Critical chance","+4%","good"]]],69:[1,[["Damage","+1%","good"]]],70:[1,[["Damage","+2%","good"]]],71:[1,[["Damage","+3%","good"]]],72:[2,[["Damage","+4%","good"]]],73:[1,[["Movement speed","+1%","good"]]],74:[1,[["Movement speed","+2%","good"]]],75:[1,[["Movement speed","+3%","good"]]],76:[2,[["Movement speed","+4%","good"]]],77:[1,[["Melee speed","+1%","good"]]],78:[1,[["Melee speed","+2%","good"]]],79:[1,[["Melee speed","+3%","good"]]],80:[2,[["Melee speed","+4%","good"]]],
 81:[2,[["Damage","+15%","good"],["Speed","+10%","good"],["Critical chance","+5%","good"],["Size","+10%","good"],["Knockback","+15%","good"]]],82:[2,[["Damage","+15%","good"],["Speed","+10%","good"],["Critical chance","+5%","good"],["Velocity","+10%","good"],["Knockback","+15%","good"]]],83:[2,[["Damage","+15%","good"],["Speed","+10%","good"],["Critical chance","+5%","good"],["Mana cost","-10%","good"],["Knockback","+15%","good"]]],84:[2,[["Damage","+17%","good"],["Critical chance","+8%","good"],["Knockback","+17%","good"]]],
 85:[2,[["Damage","+15%","good"],["Armor penetration","+10","good"],["Summon tag damage","+3","good"],["Knockback","+15%","good"]]],86:[2,[["Damage","+10%","good"],["Armor penetration","+5","good"],["Summon tag damage","+3","good"],["Knockback","+5%","good"]]],87:[2,[["Damage","+15%","good"],["Armor penetration","+8","good"]]],88:[1,[["Damage","+10%","good"],["Summon tag damage","+3","good"]]],89:[0,[["Damage","-5%","bad"],["Summon tag damage","+3","good"]]],90:[0,[["Damage","+10%","good"],["Knockback","-10%","bad"]]],91:[1,[["Damage","-5%","bad"],["Armor penetration","+10","good"]]],92:[-2,[["Damage","-30%","bad"]]],93:[-2,[["Knockback","-25%","bad"]]],94:[-2,[["Damage","-15%","bad"],["Knockback","-10%","bad"]]],95:[2,[["Armor penetration","+25","good"]]],96:[1,[["Summon tag damage","+5","good"]]],97:[2,[["Knockback","+25%","good"]]]
};
const TERRARIA_ITEM_RARITY_LEVELS=Object.freeze({
 Gray:-1,White:0,Blue:1,Green:2,Orange:3,LightRed:4,Pink:5,LightPurple:6,
 Lime:7,Yellow:8,Cyan:9,StrongRed:10,Red:10,Purple:11,
 Quest:-11,Expert:-12,Master:-13
});
const TERRARIA_ITEM_RARITY_COLORS=Object.freeze({
 "-1":"#828282","0":"#FFFFFF","1":"#9696FF","2":"#96FF96","3":"#FFC896",
 "4":"#FF9696","5":"#FF96FF","6":"#D2A0FF","7":"#96FF0A","8":"#FFFF0A",
 "9":"#05C8FF","10":"#FF2864","11":"#B428FF","-11":"#FFAF00"
});
function itemBaseRarityLevel(itemId){
 const raw=byId.get(Number(itemId))?.rarity;
 if(typeof raw==="number"&&Number.isFinite(raw))return Math.trunc(raw);
 const rarity=String(raw||"").replace(/[\s_-]/g,"");
 return Object.prototype.hasOwnProperty.call(TERRARIA_ITEM_RARITY_LEVELS,rarity)?TERRARIA_ITEM_RARITY_LEVELS[rarity]:0;
}
function prefixTextColor(itemId,prefixId){
 const base=itemBaseRarityLevel(itemId);
 const tier=Number(PREFIX_EFFECTS[Math.trunc(Number(prefixId)||0)]?.[0])||0;
 if(base===-11&&tier>0)return TERRARIA_ITEM_RARITY_COLORS["-1"];
 if(base===-12)return "#B428FF";
 if(base===-13)return "#FF554A";
 const rarity=Math.max(-1,Math.min(11,base+tier));
 return TERRARIA_ITEM_RARITY_COLORS[String(rarity)]||"#FFFFFF";
}
function prefixEffectHTML(itemId,prefixId,canUse){
 const id=Math.max(0,Math.trunc(Number(prefixId)||0));
 const supported=itemCanHavePrefix(itemId);
 if(id===0)return '<div class="prefix-effect-preview"><span class="prefix-effect-muted">'+(supported?(canUse?'No modifier selected':'Select a slot to edit Prefix'):'This item cannot receive a Prefix')+'</span></div>';
 const allowed=canUse&&itemAllowsPrefix(itemId,id);
 if(!allowed)return '<div class="prefix-effect-preview is-invalid"><span class="prefix-effect-warning">Prefix '+id+' is not available for this item</span></div>';
 const effect=PREFIX_EFFECTS[id],name=TERRARIA_PREFIX_BY_ID.get(id)?.name||("Prefix "+id);
 if(!effect)return '<div class="prefix-effect-preview"><strong>'+esc(name)+'</strong></div>';
 const tier=effect[0],tierClass=tier>0?'is-positive':tier<0?'is-negative':'is-neutral',tierText=(tier>0?'+':'')+tier;
 const rows=effect[1].map(row=>'<span class="prefix-effect-line '+(row[2]==="good"?'is-positive':'is-negative')+'"><span>'+esc(row[0])+'</span><strong>'+esc(row[1])+'</strong></span>').join('');
 return '<div class="prefix-effect-preview"><div class="prefix-effect-heading"><strong>'+esc(name)+'</strong></div><div class="prefix-effect-lines">'+rows+'</div></div>';
}
function prefixSelectHTML(itemId,value,filled){
 const current=Math.max(0,Math.trunc(Number(value)||0));
 const groups=prefixGroupsForItem(itemId),canUse=!!filled&&groups.length>0;
 const validIds=new Set(groups.flatMap(group=>group.ids));
 const orderedIds=[...validIds].sort((a,b)=>{
  const groupA=groups.find(group=>group.ids.includes(a))||groups[0];
  const qualityA=prefixQualityValueForGroup(groupA,a);
  const groupB=groups.find(group=>group.ids.includes(b))||groups[0];
  const qualityB=prefixQualityValueForGroup(groupB,b);
  return qualityA-qualityB||String(TERRARIA_PREFIX_BY_ID.get(a)?.name||"").localeCompare(String(TERRARIA_PREFIX_BY_ID.get(b)?.name||""),"en");
 });
 const selectedColor=prefixTextColor(itemId,current);
 const stale=current>0&&!validIds.has(current)
  ?'<option value="'+current+'" selected style="color:'+selectedColor+'">'+esc(TERRARIA_PREFIX_BY_ID.get(current)?.name||"Unknown Prefix")+'</option>':'';
 const options=orderedIds.map(id=>{
  const prefix=TERRARIA_PREFIX_BY_ID.get(id);
  if(!prefix)return '';
  const color=prefixTextColor(itemId,id);
  return '<option value="'+id+'" '+(current===id?'selected':'')+' style="color:'+color+'">'+esc(prefix.name)+'</option>';
 }).join('');
 const none='<option value="0" '+(current===0?'selected':'')+' style="color:'+prefixTextColor(itemId,0)+'">None</option>';
 const title=canUse?'Choose a Prefix for this item':'This item cannot receive a Prefix';
 return '<div class="prefix-control-wrap"><select class="prefix-id-select" data-slot-prop="Prefix" style="color:'+selectedColor+'" '+(canUse?'':'disabled')+' title="'+title+'">'+none+stale+options+'</select></div>';
}
function clearSlotPrefixDraft(){
 slotPrefixDraftGroup="";slotPrefixDraftIndex=-1;slotPrefixDraftItemId=-1;slotPrefixDraftValue=0;
}
function getSlotPrefixDraft(group,index,slot){
 const itemId=Number(slot?.ID)||0;
 if(slotPrefixDraftGroup!==group||slotPrefixDraftIndex!==index||slotPrefixDraftItemId!==itemId){
  slotPrefixDraftGroup=group;slotPrefixDraftIndex=index;slotPrefixDraftItemId=itemId;
  slotPrefixDraftValue=Math.max(0,Math.trunc(Number(slot?.Prefix)||0));
 }
 return slotPrefixDraftValue;
}
function setSlotPrefixDraft(group,index,slot,value){
 const next=Math.max(0,Math.trunc(Number(value)||0));
 if(!slot||Number(slot.ID)<=0||!itemAllowsPrefix(slot.ID,next))return false;
 getSlotPrefixDraft(group,index,slot);
 slotPrefixDraftValue=next;
 updateSelectedItemChangeButton();
 return true;
}
function selectedItemChangeState(group,index,slot,stackDraft=null){
 const filled=Number.isInteger(index)&&index>=0&&Number(slot?.ID)>0;
 if(!filled)return {hasChanges:false,prefixDraft:0,stackValue:0};
 const prefixDraft=getSlotPrefixDraft(group,index,slot);
 const prefixChanged=prefixDraft!==Math.max(0,Math.trunc(Number(slot.Prefix)||0));
 const stackValue=stackDraft===null?Math.max(1,Math.trunc(Number(slot.Stack)||1)):Math.max(1,Math.trunc(Number(stackDraft)||1));
 const stackChanged=stackDraft!==null&&stackValue!==Math.max(1,Math.trunc(Number(slot.Stack)||1));
 return {hasChanges:prefixChanged||stackChanged,prefixDraft,stackValue,prefixChanged,stackChanged};
}
function selectedItemChangeButtonHTML(group,index,slot,filled,stackDraft=null){
 const state=selectedItemChangeState(group,index,slot,stackDraft);
 return '<button class="inventory-stack-step inventory-spawn-button inventory-stack-reload-button" type="button" data-selected-item-change="1" '+(filled&&state.hasChanges?'':'disabled')+' aria-label="Change selected item" title="Change"><svg class="inventory-stack-reload-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5"/><path d="M4 17v-5h5"/><path d="M5.64 5.64A9 9 0 0 1 20 12"/><path d="M4 12a9 9 0 0 0 14.36 6.36"/></svg></button>';
}
function getActiveSelectedItemChangeContext(){
 let group="",index=-1,stackDraft=null;
 if(activeTab==="inventory")group="Inventory";
 else if(activeTab==="equipment"&&["Armor","Dye","MiscEquip","MiscDye"].includes(selection.group))group=selection.group;
 else if(activeTab==="banks"&&selection.group===activeBank)group=activeBank;
 if(!group||selection.group!==group||!Number.isInteger(selection.index)||selection.index<0)return null;
 index=selection.index;
 const slot=arr(group)[index];
 if(!slot||Number(slot.ID)<=0)return null;
 if(activeTab==="inventory")stackDraft=inventoryStackDraftSlotIndex===index?inventoryStackDraftCount:slot.Stack;
 else if(activeTab==="banks")stackDraft=storageStackDraftSlotGroup===group&&storageStackDraftSlotIndex===index?storageStackDraftCount:slot.Stack;
 return {group,index,slot,stackDraft};
}
function updateSelectedItemChangeButton(){
 const button=panel.querySelector("[data-selected-item-change]");
 if(!button)return;
 const context=getActiveSelectedItemChangeContext();
 if(!context){button.disabled=true;return;}
 button.disabled=!selectedItemChangeState(context.group,context.index,context.slot,activeTab==="equipment"?null:context.stackDraft).hasChanges;
}
function applySelectedItemChanges(){
 const context=getActiveSelectedItemChangeContext();
 if(!context)return false;
 const {group,index,slot,stackDraft}=context;
 const stackValue=activeTab==="equipment"?null:stackDraft;
 const state=selectedItemChangeState(group,index,slot,stackValue);
 if(!state.hasChanges)return false;
 if(state.prefixChanged)slot.Prefix=state.prefixDraft;
 if(state.stackChanged)slot.Stack=state.stackValue;
 if(group==="Inventory"){inventoryStackDraftSlotIndex=index;inventoryStackDraftCount=Math.max(1,Math.trunc(Number(slot.Stack)||1));}
 if(activeTab==="banks"){storageStackDraftSlotGroup=group;storageStackDraftSlotIndex=index;storageStackDraftCount=Math.max(1,Math.trunc(Number(slot.Stack)||1));}
 slotPrefixDraftGroup=group;slotPrefixDraftIndex=index;slotPrefixDraftItemId=Number(slot.ID)||0;slotPrefixDraftValue=Math.max(0,Math.trunc(Number(slot.Prefix)||0));
 changed();
 refreshSlotSelectionUI(group,index);
 if(activeTab==="inventory"||activeTab==="equipment")drawPreview();
 return true;
}
function prefixStatsButtonHTML(itemId,prefixId,canUse){
 const prefixAvailable=!!canUse&&Number(itemId)>0&&itemCanHavePrefix(itemId);
 const disabled=prefixAvailable?"":"disabled";
 const title=prefixAvailable?"View Prefix stats":"This item cannot receive a Prefix";
 return '<div class="prefix-stats-action">'+
  '<button type="button" class="prefix-stats-toggle" data-prefix-stats-toggle="1" '+disabled+' aria-label="View Prefix stats" title="'+title+'" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.8" cy="10.8" r="6.8"></circle><path d="m16 16 5 5"></path></svg></button>'+
  '<div class="prefix-stats-popover" hidden>'+prefixEffectHTML(itemId,prefixId,prefixAvailable)+'</div>'+
 '</div>';
}

function formatSize(n){return n>=1048576?(n/1048576).toFixed(2)+" MB":(n/1024).toFixed(1)+" KB";}
function changed(){dirty=true;updateStatus();}
function updateStatus(){const message=!wasmReady?"กำลังโหลดตัวแก้ไขในเบราว์เซอร์…":busy?"กำลังประมวลผล…":dirty?"มีการแก้ไขที่ยังไม่บันทึก":player?"เปิดไฟล์แล้ว · ไม่มีการแก้ไขค้าง":"TFA Terra-Edit · พร้อมใช้งาน";status.textContent=typeof translateWebText==="function"?translateWebText(message):message;saveBtn.disabled=!player||busy;const label=document.getElementById("fileActionsLabel");if(label)label.textContent="Export";}
async function openFile(){
 if(typeof window.showOpenFilePicker!=="function"){input.click();return;}
 try{
  const [handle]=await window.showOpenFilePicker({id:"terraria-player-file",multiple:false,types:[{description:"Terraria Player Files",accept:{"application/octet-stream":[".plr",".bak"]}}]});
  if(!handle)return;
  const file=await handle.getFile();
  const transfer=new DataTransfer();transfer.items.add(file);
  pendingFileSaveHandle=handle;input.files=transfer.files;
  input.dispatchEvent(new Event("change",{bubbles:true}));
 }catch(err){
  if(err?.name!=="AbortError")note(err.message||"เปิดหน้าต่างเลือกไฟล์ไม่สำเร็จ","error");
 }
}
["openBtn","welcomeOpen","reloadBtn"].forEach(id=>document.getElementById(id).addEventListener("click",openFile));
document.querySelectorAll(".navbtn").forEach(btn=>btn.addEventListener("click",()=>{activeTab=btn.dataset.tab;document.querySelectorAll(".navbtn").forEach(x=>x.classList.toggle("active",x===btn));render();}));
input.addEventListener("change",async e=>{
 const file=e.target.files&&e.target.files[0];if(!file)return;
 if(!/\.plr(\..+)?$/i.test(file.name)){pendingFileSaveHandle=null;note("โปรดเลือกไฟล์ผู้เล่น Terraria .plr หรือไฟล์สำรอง","warning");return;}
 if(file.size<32||file.size>32*1024*1024){pendingFileSaveHandle=null;note("ขนาดไฟล์ไม่อยู่ในช่วงที่รองรับ (32 bytes–32 MB)","error");return;}
 busy=true;updateStatus();note("กำลังอ่านและตรวจสอบโครงสร้างไฟล์ภายในเครื่อง…");
 try{
  if(!wasmReady||!window.TFAWASM)throw new Error("Browser editor is still loading. Reload the page if this continues.");
   const bytes=new Uint8Array(await file.arrayBuffer());
   const data=window.TFAWASM.parse(bytes);
   if(!data.ok||!data.player)throw new Error(data.message||"อ่านไฟล์ไม่สำเร็จ");
  player=data.player;initEquipmentLoadouts();fileName=file.name;fileBytes=bytes;fileSize=file.size;fileSaveHandle=pendingFileSaveHandle;pendingFileSaveHandle=null;dirty=false;selection={group:"Inventory",index:-1};pendingSpawnerItemId=0;pendingInventoryCount=1;inventoryCountDraftSlotIndex=-1;inventorySearchQuery="";inventoryItemCategory="all";inventorySpawnerScrollTop=0;inventorySpawnerScrollProgress=0;inventorySpawnerViewportHeight=0;inventorySpawnerRestoring=false;inventorySpawnerCurrentPage=1;inventorySpawnerFilterKey="";inventoryCategoryScrollTop=0;
  welcome.classList.add("hidden");editor.classList.remove("hidden");
  document.getElementById("quickName").textContent=file.name;document.getElementById("quickSize").textContent=formatSize(file.size);
  document.getElementById("quickVersion").textContent="Terraria player format · v"+data.version;
  document.getElementById("versionChip").textContent="PLR v"+data.version;document.getElementById("reloadBtn").disabled=false;
  render();drawPreview();note("อ่านไฟล์สำเร็จ · เวอร์ชัน "+data.version+" · ต้นฉบับยังไม่ถูกแก้ไข","success");
 }catch(err){note(err.message||"เกิดข้อผิดพลาดระหว่างอ่านไฟล์","error");}
 finally{busy=false;pendingFileSaveHandle=null;updateStatus();input.value="";}
});
async function createExportFile(){
 if(!wasmReady||!window.TFAWASM||!fileBytes)throw new Error("Browser editor is not ready.");
 const data=window.TFAWASM.export(fileBytes,buildPlayerForExport());
 if(!data||!data.ok||!(data.bytes instanceof Uint8Array))throw new Error(data?.message||"สร้างไฟล์ไม่สำเร็จ");
 const bytes=data.bytes;
 return {data,bytes,blob:new Blob([bytes],{type:"application/octet-stream"})};
}
function downloadPlayerFile(blob,outName){
 const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=outName;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function editedPlayerFileName(originalName){
 const base=String(originalName||"Player.plr").replace(/\.plr(\..+)?$/i,"");
 return base+".edited.plr";
}
function commitPlayerData(data,blob,bytes){
 fileBytes=bytes;fileSize=data.size||blob.size;dirty=false;
 document.getElementById("quickName").textContent=fileName;
 document.getElementById("quickSize").textContent=formatSize(fileSize);
}
async function saveFile(){
 if(!player||busy)return;
 if(!fileSaveHandle||typeof fileSaveHandle.createWritable!=="function"){
  note("เปิดไฟล์ผ่าน Open .plr อีกครั้ง เพื่ออนุญาตให้ Save เขียนทับไฟล์ต้นฉบับได้","warning");
  return;
 }
 busy=true;updateStatus();note("กำลังบันทึกทับไฟล์ต้นฉบับและตรวจสอบข้อมูล…");
 try{
  const permissionRequest=fileSaveHandle.requestPermission({mode:"readwrite"});
  const permission=await permissionRequest;
  if(permission!=="granted")throw new Error("ไม่ได้รับอนุญาตให้เขียนทับไฟล์ต้นฉบับ");
  const {data,blob,bytes}=await createExportFile();
  const writable=await fileSaveHandle.createWritable();
  await writable.write(blob);await writable.close();
  commitPlayerData(data,blob,bytes);
  note(WEB_SETTINGS.lang==="en"?"Saved over original file: "+fileName:"บันทึกทับไฟล์ต้นฉบับแล้ว: "+fileName,"success");
 }catch(err){
  if(err?.name!=="AbortError")note(err.message||"บันทึกทับไฟล์ต้นฉบับไม่สำเร็จ","error");
 }finally{busy=false;updateStatus();}
}
async function copyFileNameExists(directoryHandle,name){
 try{
  await directoryHandle.getFileHandle(name);
  return true;
 }catch(err){
  if(err?.name==="NotFoundError")return false;
  throw err;
 }
}
async function nextPlayerCopyFileName(directoryHandle,originalName){
 const base=String(originalName||"Player.plr").replace(/\.plr$/i,"");
 const firstCopy=base+".Copy.plr";
 if(!await copyFileNameExists(directoryHandle,firstCopy))return firstCopy;
 for(let version=1;version<=9999;version++){
  const name=base+".Copy"+version+".plr";
  if(!await copyFileNameExists(directoryHandle,name))return name;
 }
 throw new Error("ไม่สามารถหาชื่อไฟล์สำเนาที่ไม่ซ้ำได้");
}
async function saveAndCopyFile(){
 if(!player||busy)return;
 if(typeof window.showDirectoryPicker!=="function"){
  note("เบราว์เซอร์นี้ไม่รองรับการสร้างไฟล์สำเนาในโฟลเดอร์ โปรดใช้ Chrome หรือ Edge รุ่นปัจจุบัน","warning");
  return;
 }
 let directoryHandle;
 try{
  const options={id:"terraria-player-copy",mode:"readwrite"};
  if(fileSaveHandle)options.startIn=fileSaveHandle;
  directoryHandle=await window.showDirectoryPicker(options);
 }catch(err){
  if(err?.name!=="AbortError")note(err.message||"เปิดหน้าต่างเลือกโฟลเดอร์ไม่สำเร็จ","error");
  return;
 }
 busy=true;updateStatus();note("กำลังสร้างไฟล์สำเนาพร้อมตรวจสอบชื่อไฟล์ที่ซ้ำ…");
 try{
  const outName=await nextPlayerCopyFileName(directoryHandle,fileName);
  const {data,blob,bytes}=await createExportFile();
  const handle=await directoryHandle.getFileHandle(outName,{create:true});
  const writable=await handle.createWritable();
  await writable.write(blob);await writable.close();
  commitPlayerData(data,blob,bytes);
  note(WEB_SETTINGS.lang==="en"?"Created copy: "+outName:"สร้างไฟล์สำเนาแล้ว: "+outName,"success");
 }catch(err){note(err.message||"Save & Copy ไม่สำเร็จ","error");}
 finally{busy=false;updateStatus();}
}
async function downloadFile(){
 if(!player||busy)return;
 busy=true;updateStatus();note("กำลังสร้างไฟล์สำเนาสำหรับดาวน์โหลด…");
 try{
  const {data,blob,bytes}=await createExportFile();
  const outName=editedPlayerFileName(fileName);
  downloadPlayerFile(blob,outName);
  commitPlayerData(data,blob,bytes);
  note(WEB_SETTINGS.lang==="en"?"Download started: "+outName:"เริ่มดาวน์โหลดไฟล์แล้ว: "+outName,"success");
 }catch(err){note(err.message||"ดาวน์โหลดไม่สำเร็จ","error");}
 finally{busy=false;updateStatus();}
}
const fileActionsMenu=document.getElementById("fileActionsMenu");
const fileActionConfirm=document.getElementById("fileActionConfirm");
const fileActionConfirmDialog=fileActionConfirm.querySelector(".file-action-confirm-dialog");
let pendingFileActionConfirmation="";
function setFileActionsMenu(open){
 fileActionsMenu.classList.toggle("hidden",!open);saveBtn.setAttribute("aria-expanded",String(open));
}
function updateFileActionConfirmationText(){
 if(!pendingFileActionConfirmation)return;
 const copy={
  en:{
   save:{title:"Confirm Save",message:"Save changes to the original player file? This will overwrite the currently opened .plr file.",confirm:"Save"},
   saveCopy:{title:"Confirm Save & Copy",message:"Create a separate copy in the selected folder? The filename adds .Copy before .plr. If that name already exists, the next available number is added (for example, PlayerA.Copy1.plr).",confirm:"Save & Copy"},
   download:{title:"Confirm Download",message:"Create a .edited.plr copy and download it to your Downloads folder?",confirm:"Download"}
  },
  th:{
   save:{title:"ยืนยัน Save",message:"ต้องการบันทึกการแก้ไขทับไฟล์ตัวละคร .plr ต้นฉบับที่เปิดอยู่หรือไม่? ข้อมูลเดิมในไฟล์จะถูกแทนที่",confirm:"บันทึก"},
   saveCopy:{title:"ยืนยัน Save & Copy",message:"ต้องการสร้างไฟล์สำเนาในโฟลเดอร์ที่เลือกหรือไม่? ระบบจะเติม .Copy ก่อน .plr หากชื่อซ้ำจะเพิ่มเลขต่อท้าย เช่น PlayerA.Copy1.plr และ PlayerA.Copy2.plr",confirm:"บันทึกและคัดลอก"},
   download:{title:"ยืนยัน Download",message:"ต้องการสร้างไฟล์สำเนา .edited.plr และดาวน์โหลดไปยังโฟลเดอร์ Downloads หรือไม่?",confirm:"ดาวน์โหลด"}
  }
 };
 const lang=WEB_SETTINGS.lang==="th"?"th":"en",copyForAction=copy[lang][pendingFileActionConfirmation];
 document.getElementById("fileActionConfirmTitle").textContent=copyForAction.title;
 document.getElementById("fileActionConfirmMessage").textContent=copyForAction.message;
 document.getElementById("acceptFileActionConfirm").textContent=copyForAction.confirm;
 document.getElementById("cancelFileActionConfirm").textContent=lang==="th"?"ยกเลิก":"Cancel";
}
function openFileActionConfirmation(action){
 if(!player||busy)return;
 setFileActionsMenu(false);
 pendingFileActionConfirmation=action;
 updateFileActionConfirmationText();
 fileActionConfirm.classList.remove("hidden");
 fileActionConfirm.setAttribute("aria-hidden","false");
 fileActionConfirmDialog.focus();
}
function closeFileActionConfirmation(restoreFocus=true){
 fileActionConfirm.classList.add("hidden");
 fileActionConfirm.setAttribute("aria-hidden","true");
 pendingFileActionConfirmation="";
 if(restoreFocus)saveBtn.focus();
}
function executeConfirmedFileAction(){
 const action=pendingFileActionConfirmation;
 if(!action)return;
 closeFileActionConfirmation(false);
 // Invoke the file action inside the confirmation button's user gesture.
 if(action==="save")saveFile();
 else if(action==="saveCopy")saveAndCopyFile();
 else if(action==="download")downloadFile();
}
saveBtn.addEventListener("click",()=>setFileActionsMenu(fileActionsMenu.classList.contains("hidden")));
document.getElementById("saveFileOption").addEventListener("click",()=>openFileActionConfirmation("save"));
document.getElementById("saveCopyFileOption").addEventListener("click",()=>openFileActionConfirmation("saveCopy"));
document.getElementById("downloadFileOption").addEventListener("click",()=>openFileActionConfirmation("download"));
document.getElementById("acceptFileActionConfirm").addEventListener("click",executeConfirmedFileAction);
document.getElementById("cancelFileActionConfirm").addEventListener("click",()=>closeFileActionConfirmation());
fileActionConfirm.addEventListener("click",event=>{if(event.target===fileActionConfirm)closeFileActionConfirmation();});
document.addEventListener("click",event=>{if(!event.target.closest("#fileActionsWrap"))setFileActionsMenu(false);});
document.addEventListener("keydown",event=>{
 if(event.key==="Escape"&&!fileActionConfirm.classList.contains("hidden")){
  closeFileActionConfirmation();return;
 }
 if(event.key==="Escape"&&!fileActionsMenu.classList.contains("hidden")){
  setFileActionsMenu(false);saveBtn.focus();
 }
});
async function loadItems(){try{const r=await fetch("data/items.json?v=20261206-terraria-145-stack-rules");if(!r.ok)throw new Error("Missing database");const d=await r.json();items=Array.isArray(d)?d:Object.values(d);items.forEach(item=>{item.maxStackSize=maxStackForItem(item.id);});byId=new Map(items.map(x=>[Number(x.id),x]));inventoryConfigureTerrasavrTree(null);inventoryCategoryIndex=null;inventoryCategoryCounts=null;buildInventoryCategoryIndex();if(player){render();drawPreview();renderItemResults(document.getElementById("itemSearch")?.value||"");}}catch(e){console.error(e);note("Missing data/items.json","warning");}}
function colorHex(c){c=c||{};return "#"+[c.R,c.G,c.B].map(n=>Math.max(0,Math.min(255,Number(n)||0)).toString(16).padStart(2,"0")).join("");}
let hairGalleryRenderSeq=0;
function updateHairStyleGallerySelection(){
 if(!player)return;
 const selected=Number(player.HairStyle)||0;
 const buttons=[...document.querySelectorAll("#hairStyleGallery .hair-style-option")];
 let selectedButton=null;
 buttons.forEach(button=>{
  const active=Number(button.dataset.hairStyle)===selected;
  button.classList.toggle("selected",active);
  button.setAttribute("aria-pressed",String(active));
  button.setAttribute("aria-selected",String(active));
  if(active)selectedButton=button;
 });
 const name=document.getElementById("hairStyleSelectedName");
 const meta=document.getElementById("hairStyleSelectedMeta");
 if(name)name.textContent=selected===228?"No hair":"Hair style "+selected;
 if(meta)meta.textContent="Style #"+selected;
 const source=selectedButton?.querySelector("canvas");
 const target=document.getElementById("hairStyleSelectedThumb");
 if(target){
  const context=target.getContext("2d");
  context.clearRect(0,0,target.width,target.height);
  if(source)context.drawImage(source,0,0,target.width,target.height);
 }
 const noHair=document.getElementById("hairStyleSelectedNoHair");
 if(noHair)noHair.style.display=selected===228?"grid":"none";
 if(target)target.style.display=selected===228?"none":"block";
 const wrapper=document.getElementById("hairStyleDropdown");
 const trigger=wrapper?.querySelector("[aria-haspopup='listbox']");
 if(trigger)trigger.setAttribute("aria-expanded",String(!!wrapper?.classList.contains("is-open")));
}async function renderHairGalleryThumbnails(){
 const gallery=document.getElementById("hairStyleGallery");
 if(!gallery||!player)return;
 const token=++hairGalleryRenderSeq;
 const tint=player.HairColor||{R:255,G:255,B:255};
 const buttons=Array.from(gallery.querySelectorAll(".hair-style-option"));
 for(let offset=0;offset<buttons.length;offset+=24){
  const batch=buttons.slice(offset,offset+24);
  await Promise.all(batch.map(async button=>{
   const style=Number(button.dataset.hairStyle);
   const thumb=button.querySelector("canvas");
   if(!thumb)return;
   const ctx=thumb.getContext("2d",{willReadFrequently:true});
   ctx.clearRect(0,0,40,56);
   if(style===228)return;
   const path="assets/terraria/Player/Player_Hair_"+(style+1)+".png";
   const texture=await loadTexture(path);
   if(token!==hairGalleryRenderSeq||!texture||!thumb.isConnected)return;
   ctx.drawImage(texture,0,0,40,56,0,0,40,56);
   const image=ctx.getImageData(0,0,40,56),pixels=image.data;
   const tr=Math.max(0,Math.min(255,Number(tint.R)||0));
   const tg=Math.max(0,Math.min(255,Number(tint.G)||0));
   const tb=Math.max(0,Math.min(255,Number(tint.B)||0));
   for(let i=0;i<pixels.length;i+=4){
    if(pixels[i+3]===0)continue;
    pixels[i]=Math.round(pixels[i]*tr/255);
    pixels[i+1]=Math.round(pixels[i+1]*tg/255);
    pixels[i+2]=Math.round(pixels[i+2]*tb/255);
   }
   ctx.putImageData(image,0,0);
  }));
  if(token!==hairGalleryRenderSeq)return;
  await new Promise(resolve=>requestAnimationFrame(resolve));
 }
 if(token===hairGalleryRenderSeq)updateHairStyleGallerySelection();
}const SKIN_VARIANT_NAMES=["Male Default","Male Sticker","Male Gangster","Male Coat","Female Default","Female Sticker","Female Gangster","Female Coat","Dress","Female Dress"];
let skinVariantGalleryRenderSeq=0,skinVariantGalleryRendering=false;
let galleryDropdownResizeBound=false,difficultyDropdownResizeBound=false;

function positionCharacterGalleryDropdown(wrapper,trigger){
 if(!wrapper||!trigger)return;
 const menu=wrapper.querySelector(".skin-variant-dropdown-menu,.hair-style-dropdown-menu,.hair-dye-dropdown-menu");
 if(!menu)return;
 const scale=Math.max(.01,(uniformUIScale||((document.documentElement.clientWidth||window.innerWidth)/UI_REFERENCE_WIDTH))*(document.querySelector(".body.character-profile-active")?.75:1));
 const viewportWidth=(document.documentElement.clientWidth||window.innerWidth)/scale;
 const viewportHeight=window.innerHeight/scale;
 const rect=trigger.getBoundingClientRect();
 const leftAtScale=rect.left/scale;
 const triggerTop=rect.top/scale;
 const triggerBottom=rect.bottom/scale;
 const availableBelow=Math.max(0,viewportHeight-triggerBottom-10);
 const availableAbove=Math.max(0,triggerTop-10);
 let openBelow=true;
 let availableHeight=Math.min(450,availableBelow);
 if(availableHeight<150&&availableAbove>availableHeight){
  openBelow=false;
  availableHeight=Math.min(450,availableAbove);
 }
 const menuWidth=Math.max(120,Math.min(360,viewportWidth-24,availableHeight*.8));
 const menuHeight=menuWidth*1.25;
 const left=Math.max(12,Math.min(leftAtScale,viewportWidth-menuWidth-12));
 const top=openBelow?triggerBottom+8:Math.max(10,triggerTop-menuHeight-8);
 const set=(property,value)=>menu.style.setProperty(property,value,"important");
 set("position","fixed");
 set("box-sizing","border-box");
 set("width",menuWidth+"px");
 set("max-width",menuWidth+"px");
 set("height",menuHeight+"px");
 set("max-height",menuHeight+"px");
 set("aspect-ratio","4 / 5");
 set("left",left+"px");
 set("right","auto");
 set("top",top+"px");
 set("bottom","auto");
 set("margin","0");
 set("z-index","500");
 requestAnimationFrame(()=>{
  if(!wrapper.classList.contains("is-open"))return;
  const gallery=menu.querySelector(".hair-dye-gallery,.skin-variant-gallery,.hair-style-gallery");
  if(gallery){
   const firstCard=gallery.querySelector(".hair-dye-option,.skin-variant-option,.hair-style-option");
   if(firstCard){
    const cardWidth=firstCard.getBoundingClientRect().width/scale;
    gallery.style.gridAutoRows=(cardWidth*1.25)+"px";
   }
  }
 });
 if(!galleryDropdownResizeBound){
  const repositionOpenGallery=()=>{
   const open=document.querySelector("#skinVariantDropdown.is-open,#hairStyleDropdown.is-open,#hairDyeDropdown.is-open");
   if(open){
    const currentTrigger=open.querySelector("[aria-haspopup='listbox']");
    if(currentTrigger)positionCharacterGalleryDropdown(open,currentTrigger);
   }
  };
  window.addEventListener("resize",repositionOpenGallery,{passive:true});
  window.addEventListener("scroll",repositionOpenGallery,{passive:true,capture:true});
  galleryDropdownResizeBound=true;
 }
}function closeCharacterGalleryDropdowns(except=""){
 const ids=["hairStyleDropdown","hairDyeDropdown","skinVariantDropdown","difficultyDropdown"];
 ids.forEach(id=>{
  if(id===except)return;
  const wrapper=document.getElementById(id);
  if(!wrapper)return;
  wrapper.classList.remove("is-open");
  const menu=wrapper.querySelector(".skin-variant-dropdown-menu,.hair-style-dropdown-menu,.hair-dye-dropdown-menu,.difficulty-dropdown-menu");
  if(menu){menu.style.position="";menu.style.boxSizing="";menu.style.left="";menu.style.right="";menu.style.top="";menu.style.bottom="";menu.style.width="";menu.style.height="";menu.style.aspectRatio="";menu.style.maxWidth="";menu.style.maxHeight="";menu.style.margin="";menu.style.zIndex="";const gallery=menu.querySelector(".hair-dye-gallery,.skin-variant-gallery,.hair-style-gallery");if(gallery)gallery.style.gridAutoRows="";}
  wrapper.querySelector("[aria-haspopup='listbox']")?.setAttribute("aria-expanded","false");
 });
 closeAppSelectDropdowns();
 syncHairDyeGalleryAnimation();
}
function positionDifficultyDropdown(wrapper,trigger){
 if(!wrapper||!trigger)return;
 const menu=wrapper.querySelector(".difficulty-dropdown-menu");
 if(!menu)return;
 const scale=Math.max(.01,(uniformUIScale||((document.documentElement.clientWidth||window.innerWidth)/UI_REFERENCE_WIDTH))*(document.querySelector(".body.character-profile-active")?.75:1));
 const viewportWidth=(document.documentElement.clientWidth||window.innerWidth)/scale;
 const viewportHeight=window.innerHeight/scale;
 const rect=trigger.getBoundingClientRect();
 const width=Math.max(120,Math.min(rect.width/scale,viewportWidth-24));
 const height=Math.min(190,viewportHeight-20);
 const left=Math.max(12,Math.min(rect.left/scale,viewportWidth-width-12));
 const below=Math.max(0,viewportHeight-rect.bottom/scale-10);
 const above=Math.max(0,rect.top/scale-10);
 const openBelow=below>=Math.min(height,170)||below>=above;
 const requestedTop=openBelow?Math.max(10,Math.min(rect.bottom/scale+7,viewportHeight-height-10)):Math.max(10,rect.top/scale-height-7);
 const maxTop=Math.max(10,viewportHeight-height-10);
 const top=Math.max(10,Math.min(requestedTop+30,maxTop));
 const set=(property,value)=>menu.style.setProperty(property,value,"important");
 set("position","fixed");set("box-sizing","border-box");set("width",width+"px");set("max-width",width+"px");
 set("height","auto");set("max-height",height+"px");set("left",left+"px");set("right","auto");
 set("top",top+"px");set("bottom","auto");set("margin","0");set("z-index","600");
 if(!difficultyDropdownResizeBound){
  const reposition=()=>{
   const open=document.getElementById("difficultyDropdown");
   if(open?.classList.contains("is-open"))positionDifficultyDropdown(open,open.querySelector("#difficultyDropdownTrigger"));
  };
  window.addEventListener("resize",reposition,{passive:true});
  window.addEventListener("scroll",reposition,{passive:true,capture:true});
  difficultyDropdownResizeBound=true;
 }
}
function updateDifficultyDropdownUI(value){
 const difficultyIndex=Math.max(0,Math.min(3,Number(value)||0));
 const names=["Classic","Mediumcore","Hardcore","Journey"];
 const name=names[difficultyIndex];
 const label=typeof translateWebText==="function"?translateWebText(name):name;
 const wrapper=document.getElementById("difficultyDropdown");
 if(wrapper)wrapper.dataset.difficulty=String(difficultyIndex);
 const field=document.querySelector(".difficulty-select");
 if(field){field.value=String(difficultyIndex);field.dataset.difficulty=String(difficultyIndex);}
 const trigger=document.getElementById("difficultyDropdownTrigger");
 const copy=trigger?.querySelector(".difficulty-dropdown-current");
 if(copy)copy.textContent=label;
 if(trigger)trigger.dataset.difficulty=String(difficultyIndex);
 document.querySelectorAll("#difficultyDropdownMenu [data-difficulty-option]").forEach(option=>{
  const optionIndex=Number(option.dataset.difficultyOption);
  const selected=optionIndex===difficultyIndex;
  option.textContent=typeof translateWebText==="function"?translateWebText(names[optionIndex]):names[optionIndex];
  option.classList.toggle("selected",selected);
  option.setAttribute("aria-selected",String(selected));
 });
}
function updateSkinVariantGallerySelection(){
 if(!player)return;
 const selected=Number(player.SkinVariant);
 const buttons=[...document.querySelectorAll("#skinVariantGallery .skin-variant-option")];
 let selectedButton=null;
 buttons.forEach(button=>{
  const active=Number(button.dataset.skinVariant)===selected;
  button.classList.toggle("selected",active);
  button.setAttribute("aria-pressed",String(active));
  button.setAttribute("aria-selected",String(active));
  if(active)selectedButton=button;
 });
 const name=document.getElementById("skinVariantSelectedName");
 const meta=document.getElementById("skinVariantSelectedMeta");
 if(name)name.textContent=selectedButton?.querySelector(".skin-variant-name")?.textContent||"Custom";
 if(meta)meta.textContent="";
 const source=selectedButton?.querySelector("canvas");
 const target=document.getElementById("skinVariantSelectedThumb");
 if(source&&target){
  const context=target.getContext("2d");
  context.clearRect(0,0,target.width,target.height);
  context.drawImage(source,0,0,target.width,target.height);
 }
 const wrapper=document.getElementById("skinVariantDropdown");
 const trigger=wrapper?.querySelector("[aria-haspopup='listbox']");
 if(trigger)trigger.setAttribute("aria-expanded",String(!!wrapper?.classList.contains("is-open")));
}async function renderSkinVariantThumbnails(){
 const gallery=document.getElementById("skinVariantGallery");
 if(!gallery||!player)return;
 const token=++skinVariantGalleryRenderSeq;
 const currentPlayer=player;
 const options=Array.from(gallery.querySelectorAll(".skin-variant-option"));
 skinVariantGalleryRendering=true;
 try{
  await Promise.all(options.map(async button=>{
   if(token!==skinVariantGalleryRenderSeq||player!==currentPlayer)return;
   const variant=Number(button.dataset.skinVariant);
   const thumb=button.querySelector("canvas");
   if(!thumb)return;
   const variantPlayer={...currentPlayer,SkinVariant:variant};
   await renderCharacterPreview(thumb,false,2.5,false,variantPlayer);
  }));
 }catch(err){console.error("Skin variant thumbnail render failed",err);}
 finally{
  if(token===skinVariantGalleryRenderSeq){
   updateSkinVariantGallerySelection();
   skinVariantGalleryRendering=false;
   drawPreview();
   renderAppearanceSelectedThumbnails(performance.now()).catch(err=>console.error("Appearance thumbnail refresh failed",err));
   syncHairDyeAnimation();
   renderAppearanceColorThumbnails();
  }
 }
}
function maxStatStepper(key,value,min,max,step,label){
 const downDisabled=value<=min?" disabled":"";
 const upDisabled=value>=max?" disabled":"";
 return '<div class="health-mana-max-control"><span class="health-mana-divider">/</span>'+
  '<button type="button" class="health-mana-step" data-stat-step="'+key+'" data-direction="-1" aria-label="Decrease Max '+label+'" title="Decrease by '+step+'"'+downDisabled+'>-</button>'+
  '<input type="number" data-field="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" inputmode="none" aria-label="Max '+label+'" value="'+value+'" readonly>'+
  '<button type="button" class="health-mana-step" data-stat-step="'+key+'" data-direction="1" aria-label="Increase Max '+label+'" title="Increase by '+step+'"'+upDisabled+'>+</button></div>';
}
function setHealthManaField(k,v,snapStep=false){
 const maxFieldRules={HealthBaseMax:{min:100,max:400,step:20},HealthGoldMax:{min:0,max:100,step:5},ManaMax:{min:20,max:200,step:20}};
 const rule=maxFieldRules[k];
 let value=Math.max(rule?.min??0,Math.min(rule?.max??(k==="HealthGold"||k==="HealthGoldMax"?100:k==="Mana"||k==="ManaMax"?200:400),Math.trunc(Number(v)||0)));
 if(snapStep&&rule)value=Math.max(rule.min,Math.min(rule.max,rule.min+Math.round((value-rule.min)/rule.step)*rule.step));
 let health=Math.max(0,Number(player.Health)||0),healthMax=Math.max(0,Number(player.HealthMax)||0);
 let baseCurrent=Math.min(400,health),goldCurrent=Math.max(0,Math.min(100,health-400));
 let baseMax=Math.min(400,healthMax),goldMax=Math.max(0,Math.min(100,healthMax-400));
 if(k==="HealthBase"){baseCurrent=Math.min(value,baseMax);if(baseCurrent<400)goldCurrent=0;health=baseCurrent+goldCurrent;}
 else if(k==="HealthBaseMax"){baseMax=value;if(baseMax<400){goldMax=0;goldCurrent=0;}healthMax=baseMax+goldMax;health=healthMax;}
 else if(k==="HealthGold"){goldCurrent=Math.min(value,goldMax);if(goldCurrent>0)baseCurrent=400;health=Math.min(400,baseCurrent)+goldCurrent;}
 else if(k==="HealthGoldMax"){goldMax=value;if(goldMax>0)baseMax=400;healthMax=baseMax+goldMax;health=healthMax;}
 else if(k==="Mana"){player.Mana=Math.min(value,Math.max(0,Number(player.ManaMax)||0));}
 else if(k==="ManaMax"){player.ManaMax=value;player.Mana=value;}
 player.HealthMax=Math.max(0,Math.min(500,healthMax));player.Health=Math.max(0,Math.min(health,player.HealthMax));
 if(k==="Mana"||k==="ManaMax"){player.Mana=Math.max(0,Math.min(200,Number(player.Mana)||0));player.ManaMax=Math.max(0,Math.min(200,Number(player.ManaMax)||0));}
 changed();drawPreview();renderHairDyeGalleryThumbnails();
 const current=Math.max(0,Number(player.Health)||0),maximum=Math.max(0,Number(player.HealthMax)||0),mana=Math.max(0,Number(player.Mana)||0),manaMax=Math.max(0,Number(player.ManaMax)||0);
 const values={HealthBase:Math.min(400,current),HealthBaseMax:Math.min(400,maximum),HealthGold:Math.min(100,Math.max(0,current-400)),HealthGoldMax:Math.min(100,Math.max(0,maximum-400)),Mana:Math.min(200,mana),ManaMax:Math.min(200,manaMax)};
 const limits={HealthBase:values.HealthBaseMax,HealthBaseMax:400,HealthGold:values.HealthGoldMax,HealthGoldMax:100,Mana:values.ManaMax,ManaMax:200};
 for(const [key,next] of Object.entries(values)){const field=panel.querySelector('[data-field="'+key+'"]');if(field){field.max=String(limits[key]);if(field.value!==String(next))field.value=String(next);}}
 const stepRanges={HealthBaseMax:{min:100,max:400},HealthGoldMax:{min:0,max:100},ManaMax:{min:20,max:200}};
 for(const button of panel.querySelectorAll("[data-stat-step]")){const key=button.dataset.statStep,range=stepRanges[key];if(!range)continue;const value=Number(values[key])||0;button.disabled=Number(button.dataset.direction)<0?value<=range.min:value>=range.max;}
}
function setField(k,v){
 if(["HealthBase","HealthBaseMax","HealthGold","HealthGoldMax","Mana","ManaMax"].includes(k)){setHealthManaField(k,v);return;}
 player[k]=v;changed();
 if(k==="Name"){const label=document.querySelector(".character-portrait-footer strong");if(label)label.textContent=String(v||"Player");}
 if(k==="Difficulty"){const field=document.querySelector(".difficulty-select");if(field)field.dataset.difficulty=String(Number(v));updateDifficultyDropdownUI(v);const badge=document.querySelector(".character-identity .tag");if(badge)badge.textContent=difficulty(v);}if(k==="Team"){const field=document.querySelector(".team-select");if(field)field.dataset.team=String(Number(v));}
 if(["HairStyle","HairDye","SkinVariant","HairColor","SkinColor","EyeColor","ShirtColor","UndershirtColor","PantsColor","ShoeColor","Armor","Health","HealthMax","Mana","ManaMax","Team"].includes(k))drawPreview();
 if(k==="HairStyle")updateHairStyleGallerySelection();
 if(k==="HairColor")renderHairGalleryThumbnails();
 if(k==="SkinVariant")updateSkinVariantGallerySelection();
 if(k==="HairStyle"){renderAppearanceColorThumbnails(["HairColor"]);renderSkinVariantThumbnails();}
 else if(k==="SkinVariant")renderAppearanceColorThumbnails(Object.keys(APPEARANCE_COLOR_PARTS));
 else if(["HairColor","SkinColor","EyeColor","ShirtColor","UndershirtColor","PantsColor","ShoeColor"].includes(k)){renderAppearanceColorThumbnails([k]);renderSkinVariantThumbnails();}
 if(["HairStyle","HairColor","HairDye","Health","HealthMax","Mana","ManaMax","Team","Inventory"].includes(k))renderHairDyeGalleryThumbnails();
 if(k==="HairDye"){updateHairDyeEffectLabel();updateHairDyeGallerySelection();syncHairDyeAnimation();}
 if(k==="VoiceVariant")updateVoiceVariantUI();
 if(k==="VoicePitchOffset")updateVoicePitchUI(v);
 if(["HairStyle","HairDye","SkinVariant","HairColor","SkinColor","EyeColor","ShirtColor","UndershirtColor","PantsColor","ShoeColor","Health","HealthMax","Mana","ManaMax","Team"].includes(k)){
  renderAppearanceSelectedThumbnails(performance.now()).catch(err=>console.error("Appearance thumbnail refresh failed",err));
 }
}
const APPEARANCE_COLOR_ICON_FILES={HairColor:"hair",SkinColor:"skin",EyeColor:"eye",ShirtColor:"shirt",UndershirtColor:"undershirt",PantsColor:"pants",ShoeColor:"shoes"};
function colorField(label,key,value){
 const labelText=typeof translateWebText==="function"?translateWebText(label):label;
 const icon=APPEARANCE_COLOR_ICON_FILES[key]||"hair";
 return '<div class="control appearance-color-control"><div class="appearance-color-info"><canvas class="appearance-color-icon" width="64" height="64" data-appearance-icon="'+key+'" aria-hidden="true"></canvas><label for="appearanceColor'+key+'">'+esc(labelText)+'</label></div><input id="appearanceColor'+key+'" type="color" data-color="'+key+'" value="'+colorHex(value)+'" aria-label="'+esc(labelText)+'"></div>';
}
const APPEARANCE_COLOR_PARTS={SkinColor:0,EyeColor:2,UndershirtColor:4,ShirtColor:6,PantsColor:11,ShoeColor:12};
const APPEARANCE_COLOR_ICON_RULES={HairColor:{hue:[245,335],sat:0.17,base:150},SkinColor:{hue:[4,58],sat:0.08,base:172},EyeColor:{hue:[185,260],sat:0.16,base:135},ShirtColor:{hue:[15,78],sat:0.07,base:180},UndershirtColor:{hue:[125,205],sat:0.10,base:165},PantsColor:{hue:[185,265],sat:0.13,base:155},ShoeColor:{hue:[285,359],sat:0.10,base:165}};
const appearanceColorIconImages=new Map();
const appearanceColorIconTokens={};
function loadAppearanceColorIcon(key){
 const file=APPEARANCE_COLOR_ICON_FILES[key];if(!file)return Promise.resolve(null);
 const src="assets/fcg-appearance-icons/"+file+".png";
 if(!appearanceColorIconImages.has(src))appearanceColorIconImages.set(src,new Promise(resolve=>{const image=new Image();image.onload=()=>resolve(image);image.onerror=()=>resolve(null);image.src=src;}));
 return appearanceColorIconImages.get(src);
}
function tintAppearanceColorIcon(canvas,key,color,image){
 const ctx=canvas.getContext("2d");if(!ctx||!image)return;
 ctx.imageSmoothingEnabled=false;ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(image,0,0,canvas.width,canvas.height);
 const frame=ctx.getImageData(0,0,canvas.width,canvas.height),pixels=frame.data,rule=APPEARANCE_COLOR_ICON_RULES[key];if(!rule)return;
 const tint={r:Math.max(0,Math.min(255,Number(color?.R??color?.r??255))),g:Math.max(0,Math.min(255,Number(color?.G??color?.g??255))),b:Math.max(0,Math.min(255,Number(color?.B??color?.b??255)))};
 for(let i=0;i<pixels.length;i+=4){
  const r=pixels[i],g=pixels[i+1],b=pixels[i+2],a=pixels[i+3];if(a<24)continue;
  const hi=Math.max(r,g,b),lo=Math.min(r,g,b),delta=hi-lo;if(hi<58||delta<1)continue;
  let hue=0;if(hi===r)hue=60*(((g-b)/delta)%6);else if(hi===g)hue=60*((b-r)/delta+2);else hue=60*((r-g)/delta+4);if(hue<0)hue+=360;
  const saturation=hi===0?0:delta/hi;if(hue<rule.hue[0]||hue>rule.hue[1]||saturation<rule.sat)continue;
  const luminance=0.2126*r+0.7152*g+0.0722*b,shade=Math.max(0.34,Math.min(1.22,luminance/rule.base));
  pixels[i]=Math.round(Math.min(255,tint.r*shade));pixels[i+1]=Math.round(Math.min(255,tint.g*shade));pixels[i+2]=Math.round(Math.min(255,tint.b*shade));
 }
 ctx.putImageData(frame,0,0);
}
async function renderAppearanceColorIcons(onlyKeys=null){
 if(!player)return;const currentPlayer=player,keys=Array.isArray(onlyKeys)?onlyKeys:Object.keys(APPEARANCE_COLOR_ICON_FILES);
 await Promise.all(keys.map(async key=>{
  const token=(appearanceColorIconTokens[key]||0)+1;appearanceColorIconTokens[key]=token;
  const canvas=document.querySelector('[data-appearance-icon="'+key+'"]');if(!canvas)return;
  const image=await loadAppearanceColorIcon(key);
  if(appearanceColorIconTokens[key]!==token||player!==currentPlayer||!canvas.isConnected)return;
  tintAppearanceColorIcon(canvas,key,currentPlayer[key],image);
 }));
}
let appearanceColorThumbnailRenderSeq=0;
async function drawAppearanceVariantPart(context,variants,part,tint,sx=0,sy=0,dx=0,dy=0){
 for(const variant of variants){
  const path="assets/terraria/Player/Player_"+variant+"_"+part+".png";
  if(await drawFrame(context,path,tint,sx,sy,dx,dy,"multiply"))return true;
 }
 return false;
}
function fitAppearanceIllustration(thumb,sourceCanvas){
 const width=thumb.width,height=thumb.height;
 const source=sourceCanvas.getContext("2d",{willReadFrequently:true});
 const pixels=source.getImageData(0,0,sourceCanvas.width,sourceCanvas.height).data;
 let left=sourceCanvas.width,top=sourceCanvas.height,right=0,bottom=0,found=false;
 for(let y=0;y<sourceCanvas.height;y++)for(let x=0;x<sourceCanvas.width;x++){
  if(pixels[(y*sourceCanvas.width+x)*4+3]===0)continue;
  found=true;
  if(x<left)left=x;if(x+1>right)right=x+1;
  if(y<top)top=y;if(y+1>bottom)bottom=y+1;
 }
 const output=thumb.getContext("2d");
 output.clearRect(0,0,width,height);
 if(!found)return;
 const sourceWidth=right-left,sourceHeight=bottom-top;
 const padding=4;
 const scale=Math.min((width-padding*2)/sourceWidth,(height-padding*2)/sourceHeight);
 const drawWidth=sourceWidth*scale,drawHeight=sourceHeight*scale;
 const dx=(width-drawWidth)/2,dy=(height-drawHeight)/2;
 output.imageSmoothingEnabled=false;
 output.drawImage(sourceCanvas,left,top,sourceWidth,sourceHeight,dx,dy,drawWidth,drawHeight);
}

async function renderAppearanceColorThumbnails(onlyKeys=null){
 if(!player)return;
 renderAppearanceColorIcons(onlyKeys);
 const token=++appearanceColorThumbnailRenderSeq;
 const p=player;
 const keys=Array.isArray(onlyKeys)?onlyKeys:["HairColor","SkinColor","EyeColor","ShirtColor","UndershirtColor","PantsColor","ShoeColor"];
 const v=Math.max(0,Math.min(11,Number(p.SkinVariant)||0));
 const fallback={1:[1,0],2:[2,0],3:[3,0],4:[4,0],5:[5,4,0],6:[6,4,0],7:[7,4,0],8:[8,0],9:[9,4,0],10:[10,0],11:[11,10,0]};
 const variants=fallback[v]||[v];
 const female=[4,5,6,7,9].includes(v);
 const torsoFrameY=female?112:0;
 const shoulderFrameX=40,shoulderFrameY=female?168:56;
 const neutral={R:145,G:145,B:145};
 const baseCanvas=document.createElement("canvas");
 baseCanvas.width=40;baseCanvas.height=56;
 for(const key of keys){
  if(token!==appearanceColorThumbnailRenderSeq||player!==p)return;
  const thumb=document.querySelector('[data-appearance-thumb="'+key+'"]');
  if(!thumb)continue;
  const sourceCanvas=document.createElement("canvas");
  sourceCanvas.width=40;sourceCanvas.height=56;
  const context=sourceCanvas.getContext("2d");
  context.imageSmoothingEnabled=false;
  context.clearRect(0,0,40,56);
  switch(key){
   case "HairColor":{
    const style=Math.max(0,Math.min(228,Number(p.HairStyle)||0));
    if(style<228){
     let path="assets/terraria/Player/Player_Hair_"+(style+1)+".png";
     if(!await drawFrame(context,path,p.HairColor,0,0,0,0,"multiply")){
      path="assets/terraria/Player/Player_HairAlt_"+(style+1)+".png";
      await drawFrame(context,path,p.HairColor,0,0,0,0,"multiply");
     }
    }
    break;
   }
   case "SkinColor":{
    // Bare Terraria character: exposed skin layers only, with no shirt, pants or shoes.
    await drawAppearanceVariantPart(context,variants,10,p.SkinColor);
    await drawAppearanceVariantPart(context,variants,9,p.SkinColor,80,0,14,0);
    await drawAppearanceVariantPart(context,variants,3,p.SkinColor,0,torsoFrameY);
    await drawAppearanceVariantPart(context,variants,5,p.SkinColor,0,torsoFrameY);
    await drawAppearanceVariantPart(context,variants,0,p.SkinColor);
    await drawAppearanceVariantPart(context,variants,2,p.EyeColor);
    await drawAppearanceVariantPart(context,variants,15,p.SkinColor);
    await drawAppearanceVariantPart(context,variants,7,p.SkinColor,80,0);
    const style=Math.max(0,Math.min(228,Number(p.HairStyle)||0));
    if(style<228){
     let path="assets/terraria/Player/Player_Hair_"+(style+1)+".png";
     if(!await drawFrame(context,path,p.HairColor,0,0,0,0,"multiply")){
      path="assets/terraria/Player/Player_HairAlt_"+(style+1)+".png";
      await drawFrame(context,path,p.HairColor,0,0,0,0,"multiply");
     }
    }
    break;
   }
   case "EyeColor":
    await drawAppearanceVariantPart(context,variants,2,p.EyeColor);
    break;
   case "ShirtColor":
    // Keep the undershirt in neutral grey and highlight only the outer shirt and sleeves.
    await drawAppearanceVariantPart(context,variants,4,neutral,shoulderFrameX,shoulderFrameY);
    await drawAppearanceVariantPart(context,variants,6,p.ShirtColor,shoulderFrameX,shoulderFrameY);
    await drawAppearanceVariantPart(context,variants,4,neutral,0,torsoFrameY);
    await drawAppearanceVariantPart(context,variants,6,p.ShirtColor,0,torsoFrameY);
    await drawAppearanceVariantPart(context,variants,8,neutral,80,0);
    await drawAppearanceVariantPart(context,variants,13,p.ShirtColor,80,0);
    break;
   case "UndershirtColor":
    await drawAppearanceVariantPart(context,variants,4,p.UndershirtColor,shoulderFrameX,shoulderFrameY);
    await drawAppearanceVariantPart(context,variants,4,p.UndershirtColor,0,torsoFrameY);
    await drawAppearanceVariantPart(context,variants,8,p.UndershirtColor,80,0);
    break;
   case "PantsColor":
    await drawAppearanceVariantPart(context,variants,11,p.PantsColor);
    break;
   case "ShoeColor":
    await drawAppearanceVariantPart(context,variants,12,p.ShoeColor);
    break;
  }
  fitAppearanceIllustration(thumb,sourceCanvas);
 }
}

function numField(label,key,value,min,max){return '<div class="control"><label>'+label+'</label><input type="number" data-field="'+key+'" min="'+min+'" max="'+max+'" value="'+Number(value||0)+'"></div>';}
function difficulty(v){return ["Classic","Mediumcore","Hardcore","Journey"][Number(v)]||"Unknown";}
function playTimeParts(v){const total=Math.floor(Math.max(0,Number(v)||0)/10000000);return {hours:Math.floor(total/3600),minutes:Math.floor(total%3600/60),seconds:total%60};}
function formatPlayTime(v){const p=playTimeParts(v);return String(p.hours).padStart(2,"0")+":"+String(p.minutes).padStart(2,"0")+":"+String(p.seconds).padStart(2,"0");}
function playtime(v){return formatPlayTime(v);}
function render(){if(!player)return;const t=TABS[activeTab];const bodyLayout=document.querySelector(".body");bodyLayout?.classList.add("has-player");bodyLayout?.classList.toggle("character-profile-active",activeTab==="character");bodyLayout?.classList.toggle("storage-page-active",activeTab==="banks");document.getElementById("pageTitle").textContent=t[0];document.getElementById("pageDesc").textContent=t[1];({character:renderCharacter,inventory:renderInventory,equipment:renderEquipment,banks:renderBanks,buffs:renderBuffs,spawn:renderSpawn}[activeTab]||renderCharacter)();if(activeTab==="character")syncHairDyeAnimation();else stopHairDyeAnimation();updateStatus();if(typeof applyWebSettings==='function')applyWebSettings();updateUniformUIScale();}
function characterTile(label,control){return '<div class="character-tile"><label>'+label+'</label>'+control+'</div>';}
function voiceVariantLabel(value){
 const variant=Number(value)||0;
 return ["Default","Male","Female","Neutral"][variant]||("Custom #"+variant);
}
function voicePitchBounds(value){
 const pitch=Number(value)||0;
 return {min:Math.min(-1,pitch),max:Math.max(1,pitch)};
}
const VOICE_PREVIEW_AUDIO={
 male:new Audio("assets/voice-preview/voice-male.wav"),
 female:new Audio("assets/voice-preview/voice-female.wav"),
 neutral:new Audio("assets/voice-preview/voice-neutral.wav")
};
Object.values(VOICE_PREVIEW_AUDIO).forEach(audio=>{audio.preload="auto";audio.volume=0.8;});
function playVoicePreview(){
 if(!player)return;
 const variant=Number(player.VoiceVariant)||0;
 const type=variant===1?"male":variant===2?"female":variant===3?"neutral":(Number(player.SkinVariant)>=4?"female":"male");
 const audio=VOICE_PREVIEW_AUDIO[type];
 if(!audio)return;
 Object.values(VOICE_PREVIEW_AUDIO).forEach(sample=>{sample.pause();sample.currentTime=0;});
 const pitch=Math.max(-1,Math.min(1,Number(player.VoicePitchOffset)||0));
 audio.playbackRate=Math.pow(2,pitch);
 audio.preservesPitch=false;
 audio.mozPreservesPitch=false;
 audio.webkitPreservesPitch=false;
 const playback=audio.play();
 if(playback&&typeof playback.catch==="function")playback.catch(err=>console.warn("Voice preview playback was blocked",err));
}
function voiceSettingsHTML(p){
 if(Number(p.Version)<300)return "";
 const current=Math.max(0,Math.min(255,Number(p.VoiceVariant)||0));
 const variants=[0,1,2,3];
 if(!variants.includes(current))variants.push(current);
 const bounds=voicePitchBounds(p.VoicePitchOffset);
 const pitch=Number(p.VoicePitchOffset)||0;
 return '<section class="voice-settings-section">'+
  '<div class="voice-settings-card"><div class="voice-setting-group"><div class="voice-setting-heading"><label for="voiceVariantSelect">Voice variant</label><span>Choose character voice</span></div><select id="voiceVariantSelect" class="voice-variant-select" aria-label="Voice variant">'+
   variants.map(v=>'<option value="'+v+'"'+(v===current?' selected':'')+'>'+esc(voiceVariantLabel(v))+'</option>').join("")+
  '</select></div><div class="voice-setting-group voice-pitch-group"><div class="voice-setting-heading"><label for="voicePitchRange">Voice pitch</label><output id="voicePitchValue">'+(pitch>0?"+":"")+pitch.toFixed(2)+'</output></div><input id="voicePitchRange" class="voice-pitch-range" type="range" data-field="VoicePitchOffset" min="'+bounds.min+'" max="'+bounds.max+'" step="0.1" value="'+pitch+'"><div class="voice-pitch-scale"><span>'+bounds.min.toFixed(2)+'</span><span>0.00</span><span>+'+bounds.max.toFixed(2).replace(/^\+/,"")+'</span></div></div></div></section>';
}
function updateVoiceVariantUI(){
 const selected=Number(player?.VoiceVariant)||0;
 const select=document.getElementById("voiceVariantSelect");
 if(select&&Number(select.value)!==selected)select.value=String(selected);
}function updateVoicePitchUI(value=player?.VoicePitchOffset){
 const pitch=Number(value)||0;
 const output=document.getElementById("voicePitchValue");
 if(output)output.textContent=(pitch>0?"+":"")+pitch.toFixed(2);
 const range=document.getElementById("voicePitchRange");
 if(range&&Number(range.value)!==pitch)range.value=String(pitch);
}
function renderCharacter(){
 const p=player;
 const difficultyOptions=["Classic","Mediumcore","Hardcore","Journey"].map((n,i)=>'<option value="'+i+'" '+(Number(p.Difficulty)===i?"selected":"")+'>'+n+'</option>').join("");
 const difficultyChoices=["Classic","Mediumcore","Hardcore","Journey"].map((n,i)=>'<button type="button" class="difficulty-option'+(Number(p.Difficulty)===i?' selected':'')+'" role="option" data-difficulty-option="'+i+'" aria-selected="'+String(Number(p.Difficulty)===i)+'">'+esc(typeof translateWebText==="function"?translateWebText(n):n)+'</button>').join("");
 const difficultyIndex=Math.max(0,Math.min(3,Number(p.Difficulty)||0));
 const difficultyName=["Classic","Mediumcore","Hardcore","Journey"][difficultyIndex];
 const difficultyLabel=typeof translateWebText==="function"?translateWebText(difficultyName):difficultyName;
 const difficultyControl='<div class="difficulty-dropdown" id="difficultyDropdown" data-difficulty="'+difficultyIndex+'">'+
  '<button type="button" class="difficulty-dropdown-trigger" id="difficultyDropdownTrigger" data-difficulty="'+difficultyIndex+'" aria-haspopup="listbox" aria-expanded="false"><span class="difficulty-dropdown-current">'+esc(difficultyLabel)+'</span><span class="difficulty-dropdown-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M6 9l6 6 6-6"/></svg></span></button>'+
  '<div class="difficulty-dropdown-menu" id="difficultyDropdownMenu" role="listbox" aria-label="Difficulty">'+difficultyChoices+'</div>'+
  '<select class="difficulty-select" data-field="Difficulty" data-difficulty="'+difficultyIndex+'" tabindex="-1" aria-hidden="true">'+difficultyOptions+'</select>'+
 '</div>';
 const teamControl=Number(p.Version)>=283?'<select class="team-select" data-field="Team" data-team="'+Number(p.Team)+'">'+["None","Red","Green","Blue","Yellow","Pink"].map((n,i)=>'<option value="'+i+'" '+(Number(p.Team)===i?"selected":"")+'>'+n+'</option>').join("")+'</select>':'<input class="readonly" value="Not available in this file version" readonly>';
 const selectedHairStyle=Number(p.HairStyle)||0;
 const selectedHairDyeOption=HAIR_DYE_OPTIONS.find(option=>option.shader===Number(p.HairDye))||null;
 const selectedSkinVariantOption=SKIN_VARIANT_NAMES[Number(p.SkinVariant)]||null;
 const healthCurrent=Math.max(0,Number(p.Health)||0),healthMaximum=Math.max(0,Number(p.HealthMax)||0);
 const healthBaseCurrent=Math.min(400,healthCurrent),healthGoldCurrent=Math.max(0,Math.min(100,healthCurrent-400));
 const healthBaseMaximum=Math.min(400,healthMaximum),healthGoldMaximum=Math.max(0,Math.min(100,healthMaximum-400));
 const manaCurrent=Math.max(0,Math.min(200,Number(p.Mana)||0)),manaMaximum=Math.max(0,Math.min(200,Number(p.ManaMax)||0));
 const customHairDyeOption=selectedHairDyeOption?"":'<button type="button" class="hair-dye-option custom" role="option" data-hair-dye="'+Number(p.HairDye)+'" aria-selected="true"><canvas class="hair-dye-thumb" width="40" height="56" aria-hidden="true"></canvas><span class="hair-dye-name">Unsupported Hair Dye</span></button>';
 const customSkinVariantOption=selectedSkinVariantOption===null?'<button type="button" class="skin-variant-option custom" role="option" data-skin-variant="'+Number(p.SkinVariant)+'" aria-selected="true"><canvas class="skin-variant-thumb" width="144" height="128" aria-hidden="true"></canvas><span class="skin-variant-name">Custom</span></button>':"";
 panel.innerHTML=
 '<div class="character-profile">'+
  '<div class="character-hero">'+
   '<div class="character-preview-column">'+
    '<section class="character-portrait">'+
     '<div class="character-portrait-stage"><div class="character-portrait-glow"></div><canvas id="characterProfileCanvas" width="144" height="128" aria-label="Character preview"></canvas></div>'+
    '</section>'+
    '<div class="character-portrait-controls"><div class="profile-zoom-tools" aria-label="Character preview zoom"><button type="button" class="icon-btn" id="profileZoomSmaller" title="Zoom out" aria-label="Zoom out">-</button><span id="profileZoom">100%</span><button type="button" class="icon-btn" id="profileZoomLarger" title="Zoom in" aria-label="Zoom in">+</button><button type="button" class="profile-zoom-reset" id="profileZoomReset" title="Reset zoom" aria-label="Reset zoom">Reset</button></div></div>'+
   '</div>'+   '<section class="character-identity">'+
    '<div class="character-card-label profile-tab-header" role="group" aria-label="Player profile sections">'+
     '<button type="button" class="profile-tab'+(activeProfileTab==="profile"?" active":"")+'" id="profileTabProfile" aria-pressed="'+String(activeProfileTab==="profile")+'" data-profile-tab="profile">Profile</button>'+
     '<button type="button" class="profile-tab'+(activeProfileTab==="appearance"?" active":"")+'" id="profileTabAppearance" aria-pressed="'+String(activeProfileTab==="appearance")+'" data-profile-tab="appearance">Appearance</button>'+

    '</div>'+
    '<div id="profilePanelProfile" class="profile-tab-panel profile-tab-panel-profile'+(activeProfileTab==="profile"?"":" hidden")+'" data-profile-panel="profile" role="tabpanel" aria-labelledby="profileTabProfile">'+
    '<div class="character-profile-details">'+
     characterTile("Player name",'<input type="text" data-field="Name" maxlength="128" value="'+esc(p.Name)+'">')+
     characterTile("Difficulty",difficultyControl)+
     characterTile("Team",teamControl)+
     characterTile("Play Time",'<div class="playtime-fields"><label class="playtime-part"><input id="playtimeHours" type="number" min="0" max="99999999" step="1" inputmode="numeric" aria-label="Hours" data-playtime-part="hours" value="'+playTimeParts(p.PlayTime).hours+'"><span>HR</span></label><label class="playtime-part"><input id="playtimeMinutes" type="number" min="0" max="59" step="1" inputmode="numeric" aria-label="Minutes" data-playtime-part="minutes" value="'+playTimeParts(p.PlayTime).minutes+'"><span>MIN</span></label><label class="playtime-part"><input id="playtimeSeconds" type="number" min="0" max="59" step="1" inputmode="numeric" aria-label="Seconds" data-playtime-part="seconds" value="'+playTimeParts(p.PlayTime).seconds+'"><span>SEC</span></label></div>')+
    '</div>'+
    '<div class="character-profile-health">'+

     '<div class="health-mana-grid">'+
      '<div class="health-mana-panel"><label class="health-mana-label"><svg class="health-mana-icon health-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/></svg><span>Health</span></label><div class="health-mana-values"><input type="number" data-field="HealthBase" min="0" max="'+healthBaseMaximum+'" step="1" inputmode="numeric" aria-label="Health" value="'+healthBaseCurrent+'">'+maxStatStepper("HealthBaseMax",healthBaseMaximum,100,400,20,"Health")+'</div></div>'+
      '<div class="health-mana-panel gold-health-panel"><label class="health-mana-label"><svg class="health-mana-icon gold-health-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/></svg><span>Gold Hearts</span></label><div class="health-mana-values"><input type="number" data-field="HealthGold" min="0" max="'+healthGoldMaximum+'" step="1" inputmode="numeric" aria-label="Gold Hearts" value="'+healthGoldCurrent+'">'+maxStatStepper("HealthGoldMax",healthGoldMaximum,0,100,5,"Gold Hearts")+'</div></div>'+
      '<div class="health-mana-panel"><label class="health-mana-label"><svg class="health-mana-icon mana-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.2 2.8 6 6.6.7-4.9 4.4 1.4 6.5-5.9-3.3-5.9 3.3 1.4-6.5-4.9-4.4 6.6-.7L12 2.2Z"/></svg><span>Mana</span></label><div class="health-mana-values"><input type="number" data-field="Mana" min="0" max="'+manaMaximum+'" step="1" inputmode="numeric" aria-label="Mana" value="'+manaCurrent+'">'+maxStatStepper("ManaMax",manaMaximum,20,200,20,"Mana")+'</div></div>'+
     '</div>'+
    '</div>'+
    '<section class="character-progress profile-progress"><div class="character-section-title"><h3>Progress</h3><span>EDITABLE STATS</span></div><div class="progress-grid">'+
   '<div class="progress-tile"><label for="progressExtraAccessory">Extra accessory slot</label><input id="progressExtraAccessory" class="progress-toggle" type="checkbox" data-field="ExtraAccessory" aria-label="Extra accessory slot"' +(p.ExtraAccessory?" checked":"")+(p.Version<145?" disabled":"") + '></div>'+
   '<div class="progress-tile"><label for="progressBiomeTorches">Biome torches</label><input id="progressBiomeTorches" class="progress-toggle" type="checkbox" data-field="UnlockedBiomeTorches" aria-label="Biome torches"' +(p.UnlockedBiomeTorches?" checked":"")+(p.Version<230?" disabled":"") + '></div>'+
   '<div class="progress-tile"><label for="pveDeathsInput">PVE deaths</label><input id="pveDeathsInput" class="progress-number" type="number" data-field="NumberOfDeathsPVE" min="0" max="2147483647" step="1" inputmode="numeric" aria-label="PVE deaths" value="' +Math.max(0,Math.min(2147483647,Number(p.NumberOfDeathsPVE)||0))+ '"' +(p.Version<269?" disabled":"") + '></div>'+
  '</div></section>'+    '</div>'+


    '<div id="profilePanelAppearance" class="profile-tab-panel profile-tab-panel-appearance'+(activeProfileTab==="appearance"?"":" hidden")+'" data-profile-panel="appearance">'+  '<div class="character-section-title"><h3>Appearance</h3><span>PLAYER CUSTOMIZATION</span></div>'+
  '<div class="hair-galleries-row">'+
   '<section class="skin-variant-section"><div class="character-section-title"><h3>Skin variant</h3><span>10 STYLES</span></div>'+
     '<div class="skin-variant-dropdown" id="skinVariantDropdown">'+
      '<button type="button" class="skin-variant-dropdown-trigger" id="skinVariantDropdownTrigger" aria-haspopup="listbox" aria-expanded="false"><canvas id="skinVariantSelectedThumb" class="skin-variant-dropdown-thumb" width="144" height="128" aria-hidden="true"></canvas><span class="skin-variant-dropdown-copy"><strong id="skinVariantSelectedName">'+esc(selectedSkinVariantOption?(typeof translateWebText==="function"?translateWebText(selectedSkinVariantOption):selectedSkinVariantOption):"Custom")+'</strong><small id="skinVariantSelectedMeta">#'+Number(p.SkinVariant)+'</small></span><span class="gallery-dropdown-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M6 9l6 6 6-6"/></svg></span></button>'+
      '<div class="skin-variant-dropdown-menu" id="skinVariantDropdownMenu"><div class="skin-variant-gallery" id="skinVariantGallery">'+
       customSkinVariantOption+
       SKIN_VARIANT_NAMES.map((name,variant)=>'<button type="button" class="skin-variant-option" role="option" data-skin-variant="'+variant+'" aria-selected="false" title="'+esc(name)+'"><canvas class="skin-variant-thumb" width="144" height="128" aria-hidden="true"></canvas><span class="skin-variant-name">'+esc(typeof translateWebText==="function"?translateWebText(name):name)+'</span></button>').join("")+
      '</div></div>'+
     '</div></section>'+
   '<section class="hair-style-section"><div class="character-section-title"><h3>Hair style</h3><span>229 STYLES</span></div>'+
    '<div class="hair-style-dropdown" id="hairStyleDropdown">'+
     '<button type="button" class="hair-style-dropdown-trigger" id="hairStyleDropdownTrigger" aria-haspopup="listbox" aria-expanded="false">'+
      '<span class="hair-style-dropdown-current"><span id="hairStyleSelectedNoHair" class="hair-style-empty" style="display:'+(selectedHairStyle===228?'grid':'none')+'">—</span><canvas id="hairStyleSelectedThumb" class="hair-style-dropdown-thumb" width="40" height="56" aria-hidden="true" style="display:'+(selectedHairStyle===228?'none':'block')+'"></canvas><span class="hair-style-dropdown-copy"><strong id="hairStyleSelectedName">'+(selectedHairStyle===228?'No hair':'Hair style '+selectedHairStyle)+'</strong><small id="hairStyleSelectedMeta">Style #'+selectedHairStyle+'</small></span></span><span class="gallery-dropdown-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M6 9l6 6 6-6"/></svg></span>'+
     '</button>'+
     '<div class="hair-style-dropdown-menu" id="hairStyleDropdownMenu"><div class="hair-style-gallery" id="hairStyleGallery" role="listbox" aria-label="Hair styles">'+
      Array.from({length:229},(_,style)=>'<button type="button" class="hair-style-option'+(selectedHairStyle===style?' selected':'')+'" role="option" aria-selected="'+String(selectedHairStyle===style)+'" aria-pressed="'+String(selectedHairStyle===style)+'" data-hair-style="'+style+'" title="'+(style===228?'No hair':'Hair style '+style)+'">'+(style===228?'<span class="hair-style-empty">—</span>':'<canvas class="hair-style-thumb" width="40" height="56" aria-hidden="true"></canvas>')+'<span class="hair-style-id">'+(style===228?'No hair':style)+'</span></button>').join("")+
     '</div></div>'+
    '</div></section>'+
   '<section class="hair-dye-section"><div class="character-section-title"><h3>Hair Dye</h3><span>13 DYES</span></div>'+
     '<div class="hair-dye-dropdown" id="hairDyeDropdown">'+
      '<button type="button" class="hair-dye-dropdown-trigger" id="hairDyeDropdownTrigger" aria-haspopup="listbox" aria-expanded="false">'+
       '<span class="hair-dye-dropdown-current"><img id="hairDyeSelectedIcon" class="hair-dye-dropdown-item-icon" src="assets/terraria/Items/Item_'+(selectedHairDyeOption?.item||0)+'.png?assets='+TERRARIA_ASSET_VERSION+'" alt=""><canvas id="hairDyeSelectedThumb" class="hair-dye-dropdown-thumb" width="40" height="56" aria-hidden="true"></canvas><span class="hair-dye-dropdown-copy"><strong id="hairDyeSelectedName">'+esc(selectedHairDyeOption?(typeof translateWebText==="function"?translateWebText(selectedHairDyeOption.name):selectedHairDyeOption.name):hairDyeName(p.HairDye))+'</strong><small id="hairDyeSelectedMeta"></small></span></span><span class="gallery-dropdown-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" focusable="false"><path d="M6 9l6 6 6-6"/></svg></span>'+
      '</button>'+
      '<div class="hair-dye-dropdown-menu" id="hairDyeDropdownMenu"><div class="hair-dye-gallery" id="hairDyeGallery">'+
       customHairDyeOption+
       HAIR_DYE_OPTIONS.map(option=>'<button type="button" class="hair-dye-option" role="option" data-hair-dye="'+option.shader+'" aria-selected="false" title="'+esc(option.name)+'"><span class="hair-dye-option-top"><img class="hair-dye-item-icon" src="assets/terraria/Items/Item_'+option.item+'.png?assets='+TERRARIA_ASSET_VERSION+'" alt=""></span><canvas class="hair-dye-thumb" width="40" height="56" aria-hidden="true"></canvas><span class="hair-dye-name">'+esc(typeof translateWebText==="function"?translateWebText(option.name):option.name)+'</span></button>').join("")+
      '</div></div>'+
     '</div></section>'+
   '</div>'+
   '<section class="character-colors appearance-colors-row"><div class="character-section-title"><h3>Appearance colors</h3><span>LIVE PREVIEW</span></div><div class="color-row">'+
   colorField("Hair","HairColor",p.HairColor)+colorField("Skin","SkinColor",p.SkinColor)+colorField("Eye","EyeColor",p.EyeColor)+colorField("Shirt","ShirtColor",p.ShirtColor)+colorField("Undershirt","UndershirtColor",p.UndershirtColor)+colorField("Pants","PantsColor",p.PantsColor)+colorField("Shoe","ShoeColor",p.ShoeColor)+
  '</div></section>'+
  voiceSettingsHTML(p)+
    '</div>'+   '</section>'+
  '</div>'+
 '</div>';
 bindProfileZoomControls();
 updateEquipmentPreviewToggle();
 updateVoiceVariantUI();
 updateVoicePitchUI();
 drawPreview();
 updateHairStyleGallerySelection();
 renderHairGalleryThumbnails();
 updateHairDyeEffectLabel();
 updateHairDyeGallerySelection();
 renderHairDyeGalleryThumbnails();
 updateSkinVariantGallerySelection();
 renderSkinVariantThumbnails();
}
function updateEquipmentPreviewToggle(){
 const button=document.getElementById("equipmentPreviewToggle");
 if(!button)return;
 const enabled=showEquipmentInPreview;
 const label=enabled?(WEB_SETTINGS.lang==="en"?"Hide equipment":"ซ่อนของสวมใส่"):(WEB_SETTINGS.lang==="en"?"Show equipment":"เปิดดูของสวมใส่");
 button.classList.toggle("is-on",enabled);
 button.setAttribute("aria-pressed",String(enabled));
 button.setAttribute("aria-label",label);
 button.title=label;
 const state=button.querySelector(".equipment-toggle-state");if(state)state.textContent=enabled?"ON":"OFF";
}
function arr(g){return Array.isArray(player[g])?player[g]:[];}
const ANIMATED_ITEM_IDS=new Set([71,3453,75,73,3454,3455,74,5644,72,575,547,520,548,521,549,3581,3580]);
const TERRARIA_LOCAL_ASSETS=new Map(),TERRARIA_LOCAL_OBJECT_URLS=new Map();
function terrariaAssetKeyFromFile(file){
 const relative=(file.webkitRelativePath||"").replace(/\\/g,"/");
 const match=relative.match(/(?:^|\/)terraria\/(.+)$/i);
 return match?match[1].toLowerCase():"";
}
function terrariaLocalAssetURL(path){
 const clean=String(path||"").split("?")[0],match=clean.match(/^assets\/terraria\/(.+)$/i);
 if(!match)return "";
 const key=match[1].replace(/\\/g,"/").toLowerCase(),file=TERRARIA_LOCAL_ASSETS.get(key);
 if(!file)return "";
 if(!TERRARIA_LOCAL_OBJECT_URLS.has(key))TERRARIA_LOCAL_OBJECT_URLS.set(key,URL.createObjectURL(file));
 return TERRARIA_LOCAL_OBJECT_URLS.get(key);
}
function terrariaStaticAssetURL(path){
 if(window.TFA_STATIC_TERRARIA_ASSETS!==true)return "";
 const clean=String(path||"").split("?")[0];
 return /^assets\/terraria\//i.test(clean)?clean:"";
}
function terrariaResolvedAssetURL(path){return terrariaLocalAssetURL(path)||terrariaStaticAssetURL(path);}function terrariaFallbackImageData(img){
 const id=Number(img.dataset.itemId)||0,item=byId.get(id),tags=Array.isArray(item?.categoryTags)?item.categoryTags:[];
 const cls=String(img.className||"");
 let glyph='<path d="M32 10 39 25 55 27 43 38 46 54 32 46 18 54 21 38 9 27 25 25Z"/>';
 if(cls.includes("inventory-delete-icon"))glyph='<path d="M15 21h34M25 21v-6h14v6M20 21l3 33h18l3-33M28 29v17M36 29v17"/>';
 else if(cls.includes("inventory-favorite-icon"))glyph='<path d="m32 10 7 14 15 2-11 11 3 16-14-8-14 8 3-16-11-11 15-2Z"/>';
 else if(tags.includes("class_melee"))glyph='<path d="m42 10 12 12-23 23-12-12ZM18 38l8 8-9 9-8-8Z"/>';
 else if(tags.includes("consumables_all"))glyph='<path d="M25 9h14v9l6 7v26H19V25l6-7ZM25 18h14M20 35h24"/>';
 else if(tags.includes("placeables_all"))glyph='<path d="m10 23 22-12 22 12-22 12ZM10 23v25l22 12V35ZM54 23v25L32 60"/>';
 const hue=(id*37+205)%360;
 const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="9" fill="hsl('+hue+' 22% 20%)" stroke="#596575" stroke-width="2"/><g fill="none" stroke="#d2dce8" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">'+glyph+'</g></svg>';
 return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
}
function tfaHandleTerrariaImageError(img){
 if(!(img instanceof HTMLImageElement)||img.dataset.tfaFallback==="1")return;
 const path=img.dataset.tfaTerrariaSrc||img.getAttribute("src")||"";
 if(!/^assets\/terraria\//i.test(path))return;
 img.dataset.tfaTerrariaSrc=path.split("?")[0];img.dataset.tfaFallback="1";img.onerror=null;img.src=terrariaFallbackImageData(img);
}
window.tfaHandleTerrariaImageError=tfaHandleTerrariaImageError;
document.addEventListener("error",event=>{const img=event.target,path=img instanceof HTMLImageElement?(img.dataset.tfaTerrariaSrc||img.getAttribute("src")||""):"";if(/^assets\/terraria\//i.test(path)){tfaHandleTerrariaImageError(img);event.stopImmediatePropagation();}},true);function bindTerrariaImage(img){
 if(!(img instanceof HTMLImageElement))return;
 const raw=img.dataset.tfaTerrariaSrc||img.getAttribute("src")||"",path=raw.split("?")[0];
 if(!/^assets\/terraria\//i.test(path))return;
 img.dataset.tfaTerrariaSrc=path;
 const url=terrariaResolvedAssetURL(path);
 if(url&&img.getAttribute("src")!==url){img.dataset.tfaFallback="";img.src=url;}else if(!url&&img.dataset.tfaFallback!=="1"){img.dataset.tfaFallback="1";img.onerror=null;img.src=terrariaFallbackImageData(img);}
}
function bindTerrariaImages(root=document){
 if(root instanceof HTMLImageElement){bindTerrariaImage(root);return;}
 if(root?.querySelectorAll)root.querySelectorAll("img").forEach(bindTerrariaImage);
}
const terrariaImageObserver=new MutationObserver(records=>records.forEach(record=>{
 if(record.type==="attributes")bindTerrariaImage(record.target);
 else record.addedNodes.forEach(node=>{if(node.nodeType===1)bindTerrariaImages(node);});
}));
terrariaImageObserver.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["src"]});bindTerrariaImages(document);const TERRARIA_ASSET_VERSION="20261206-fcg-item353-icon";
function itemIconHTML(id,className="item-icon"){
 const itemId=Number(id)||0;if(itemId<=0)return "";
 const animated=ANIMATED_ITEM_IDS.has(itemId);
 const baseSrc=itemId===353?"assets/terraria/Items/Item_353_Icon.png":animated?"assets/terraria/ItemAnimations/Item_"+itemId+".gif":"assets/terraria/Items/Item_"+itemId+".png";
 const src=terrariaResolvedAssetURL(baseSrc)||terrariaFallbackImageData({dataset:{itemId:String(itemId)},className:className});
 const classes=className+(animated?" animated-item-icon":"")+" terraria-item-sprite";
 const frameClass="terraria-"+className+"-frame";
 return '<span class="terraria-item-icon-frame '+frameClass+'"><img class="'+classes+'" data-item-id="'+itemId+'" data-animated="'+String(animated)+'" data-tfa-terraria-src="'+baseSrc+'" src="'+src+'" alt="" loading="eager" decoding="async" onerror="window.tfaHandleTerrariaImageError(this)"></span>';
}
function equipmentSlotPlaceholderFrame(g,i){
 if(g==="Armor"){
  if(i>=0&&i<3)return [0,2,4][i];
  if(i>=3&&i<10)return 17;
  if(i>=10&&i<13)return [1,3,5][i-10];
  if(i>=13&&i<20)return 14;
 }
 if(g==="Dye")return 21;
 if(g==="MiscEquip")return [10,19,9,11,8][i]??-1;
 if(g==="MiscDye")return i>=0&&i<5?21:-1;
 return -1;
}
function slotHTML(g,i){
 const x=arr(g)[i]||{ID:0,Stack:0},filled=Number(x.ID)>0,sel=selection.group===g&&selection.index===i;const placeholderFrame=filled?-1:equipmentSlotPlaceholderFrame(g,i);
 return '<button class="slot-cell '+(filled?"filled":"empty")+(sel?" selected":"")+'" data-slot-group="'+g+'" data-slot-index="'+i+'" title="'+esc(dbName(x.ID))+' · Slot '+(i+1)+'">'+(filled?itemIconHTML(x.ID,"slot-item-icon"):placeholderFrame>=0?'<img class="equipment-slot-placeholder" src="assets/terraria/UI/EquipSlot_'+placeholderFrame+'.png?v=20261206-dye-icon-rollback-v1" alt="" draggable="false">':'<span class="slot-plus">+</span>')+'<span class="slot-id">'+(filled?"#"+x.ID:i+1)+'</span>'+(x.Stack>1?'<span class="slot-count">x'+x.Stack+'</span>':"")+(x.Favorite?'<img class="fav" src="assets/terraria/UI/Favorite_Item.png" alt="" draggable="false">':"")+'</button>';
}
function slots(g,label,start,end){return '<div class="slot-group-title">'+label+' <span class="slot-meta">('+(end-start)+' slots)</span></div><div class="slots-grid">'+Array.from({length:end-start},(_,n)=>slotHTML(g,start+n)).join("")+'</div>';}
function ensureSelection(g){const a=arr(g);if(g==="Inventory"&&selection.group==="Inventory"&&selection.index===-1)return selection;if(selection.group!==g||selection.index<0||selection.index>=a.length)selection={group:g,index:g==="Inventory"?-1:0};return selection;}
const INVENTORY_BASE_CATEGORIES=[
 {id:"all",en:"All items",th:"ทั้งหมด"},
 {id:"short_swords",en:"Short swords",th:"ดาบสั้น"},{id:"swords",en:"Swords & blades",th:"ดาบและคมดาบ"},{id:"daggers",en:"Daggers & throwing knives",th:"\u0e21\u0e35\u0e14\u0e2a\u0e31\u0e49\u0e19\u0e41\u0e25\u0e30\u0e21\u0e35\u0e14\u0e02\u0e27\u0e49\u0e32\u0e07"},{id:"knives",en:"Knives",th:"มีด"},{id:"fists",en:"Fists & gauntlets",th:"อาวุธหมัดและสนับมือ"},{id:"spears",en:"Spears & polearms",th:"หอกและอาวุธด้ามยาว"},{id:"yoyos",en:"Yoyos",th:"โยโย่"},{id:"flails",en:"Flails & maces",th:"ลูกตุ้มและกระบอง"},{id:"boomerangs",en:"Boomerangs",th:"บูมเมอแรง"},{id:"whips",en:"Whips",th:"แส้"},{id:"bows",en:"Bows & repeaters",th:"ธนูและหน้าไม้"},{id:"guns",en:"Guns & firearms",th:"ปืน"},{id:"launchers",en:"Launchers & cannons",th:"เครื่องยิงและปืนใหญ่"},{id:"throwing_weapons",en:"Other throwing weapons",th:"อาวุธขว้างชนิดอื่น"},
 {id:"magic_books",en:"Spell books & tomes",th:"หนังสือเวทมนตร์"},{id:"magic_staves",en:"Magic staves",th:"คทาเวทมนตร์"},{id:"magic_rods",en:"Magic rods",th:"คทาและไม้เท้าเวทมนตร์"},{id:"magic_wands",en:"Magic wands",th:"ไม้กายสิทธิ์"},{id:"magic_scepters",en:"Magic scepters",th:"คทาพิเศษ"},{id:"magic_guns",en:"Magic guns & blasters",th:"ปืนเวทมนตร์และบลาสเตอร์"},{id:"magic_misc",en:"Other magic weapons",th:"อาวุธเวทมนตร์อื่นๆ"},{id:"summon_minions",en:"Minion summon weapons",th:"อาวุธเรียกมินเนียน"},{id:"summon_sentries",en:"Sentry summon weapons",th:"อาวุธเรียกป้อมอัญเชิญ"},
 {id:"pickaxes",en:"Pickaxes",th:"พลั่วขุด"},{id:"drills",en:"Drills",th:"สว่าน"},{id:"axes",en:"Axes",th:"ขวาน"},{id:"chainsaws",en:"Chainsaws",th:"เลื่อยยนต์"},{id:"hammers",en:"Hammers & hamaxes",th:"ค้อนและขวานค้อน"},{id:"fishing_rods",en:"Fishing rods",th:"เบ็ดตกปลา"},{id:"bug_nets",en:"Bug nets",th:"ตาข่ายจับแมลง"},{id:"paint_tools",en:"Paint tools",th:"อุปกรณ์ทาสี"},{id:"wiring_tools",en:"Wiring tools",th:"เครื่องมือเดินสายไฟ"},{id:"utility_tools",en:"Other utility tools",th:"เครื่องมืออรรถประโยชน์"},
 {id:"arrows",en:"Arrows",th:"ลูกธนู"},{id:"bullets",en:"Bullets",th:"กระสุนปืน"},{id:"rockets",en:"Rockets & launcher ammo",th:"จรวดและกระสุนเครื่องยิง"},{id:"darts",en:"Darts",th:"ลูกดอก"},{id:"explosive_ammo",en:"Explosives & bombs",th:"วัตถุระเบิดและระเบิด"},{id:"special_ammo",en:"Other special ammunition",th:"กระสุนพิเศษชนิดอื่น"},{id:"golf_clubs",en:"Golf clubs",th:"ไม้กอล์ฟ"},{id:"golf_equipment",en:"Golf balls & accessories",th:"ลูกกอล์ฟและอุปกรณ์กอล์ฟ"},{id:"teleport_tools",en:"Teleportation tools",th:"อุปกรณ์เคลื่อนย้าย"},{id:"unique_weapons",en:"Other unique weapons",th:"อาวุธชนิดพิเศษอื่นๆ"},
 {id:"armor_head",en:"Armor: head",th:"ชุดเกราะ: ส่วนหัว"},{id:"armor_body",en:"Armor: body",th:"ชุดเกราะ: ส่วนลำตัว"},{id:"armor_legs",en:"Armor: legs",th:"ชุดเกราะ: ส่วนขา"},{id:"vanity",en:"Vanity & costumes",th:"ชุดแฟชั่นและเครื่องแต่งกาย"},{id:"vanity_accessories",en:"Vanity accessories",th:"เครื่องประดับแฟชั่น"},{id:"boss_masks",en:"Boss masks",th:"หน้ากากบอส"},{id:"wings",en:"Wings",th:"ปีก"},{id:"boots",en:"Boots & movement gear",th:"รองเท้าและอุปกรณ์เคลื่อนที่"},{id:"balloons",en:"Balloons & flight accessories",th:"ลูกโป่งและเครื่องประดับบิน"},{id:"shields",en:"Shields",th:"โล่"},{id:"hooks",en:"Hooks & grappling",th:"ตะขอเกี่ยว"},{id:"accessory_combat",en:"Combat accessories",th:"เครื่องประดับต่อสู้"},{id:"accessory_melee",en:"Melee accessories",th:"เครื่องประดับสายประชิด"},{id:"accessory_ranged",en:"Ranged accessories",th:"เครื่องประดับสายระยะไกล"},{id:"accessory_magic",en:"Magic accessories",th:"เครื่องประดับสายเวท"},{id:"accessory_summon",en:"Summoner accessories",th:"เครื่องประดับสายอัญเชิญ"},{id:"accessory_yoyo",en:"Yoyo accessories",th:"เครื่องประดับโยโย่"},{id:"accessory_defense",en:"Defense & immunity accessories",th:"เครื่องประดับป้องกันและต้านสถานะ"},{id:"accessory_fishing",en:"Fishing accessories",th:"เครื่องประดับตกปลา"},{id:"accessory_building",en:"Building & construction accessories",th:"เครื่องประดับก่อสร้าง"},{id:"accessory_economy",en:"Money & loot accessories",th:"เครื่องประดับเงินและของดรอป"},{id:"accessory_mobility",en:"Mobility accessories",th:"เครื่องประดับเคลื่อนที่"},{id:"accessory_info",en:"Information accessories",th:"เครื่องประดับแสดงข้อมูล"},{id:"accessory_utility",en:"Utility accessories",th:"เครื่องประดับอรรถประโยชน์"},
 {id:"pets",en:"Pets & companions",th:"สัตว์เลี้ยงและเพื่อนร่วมทาง"},{id:"light_pets",en:"Light pets",th:"สัตว์เลี้ยงให้แสงสว่าง"},{id:"mounts",en:"Mounts",th:"พาหนะ"},{id:"minecarts",en:"Minecarts",th:"รถราง"},{id:"critters",en:"Critters & wildlife",th:"สัตว์ตัวเล็กและสัตว์ป่า"},{id:"kites",en:"Kites",th:"ว่าว"},{id:"fishing_bait",en:"Fishing bait",th:"เหยื่อตกปลา"},{id:"fishing_equipment",en:"Fishing bobbers & equipment",th:"ทุ่นตกปลาและอุปกรณ์ตกปลา"},{id:"fishing_catches",en:"Fish & fishing catches",th:"ปลาและของที่ตกได้"},
 {id:"food",en:"Food & drinks",th:"อาหารและเครื่องดื่ม"},{id:"healing",en:"Healing & life recovery",th:"ยาฟื้นฟูพลังชีวิต"},{id:"mana",en:"Mana recovery",th:"ยาฟื้นฟูมานา"},{id:"buff_potions",en:"Buff & combat potions",th:"ยาบัฟและยาเพิ่มพลังต่อสู้"},{id:"utility_potions",en:"Utility & exploration potions",th:"ยาสำรวจและอรรถประโยชน์"},{id:"flasks",en:"Weapon flasks",th:"น้ำยาเคลือบอาวุธ"},{id:"dyes",en:"Dyes",th:"สีย้อม"},{id:"hair_dyes",en:"Hair dyes",th:"สีย้อมผม"},
 {id:"boss_bags",en:"Boss treasure bags",th:"ถุงสมบัติบอส"},{id:"loot_bags",en:"Loot bags & presents",th:"ถุงสุ่มของและของขวัญ"},{id:"crates",en:"Fishing crates & supply crates",th:"ลังตกปลาและลังเสบียง"},{id:"boss_summons",en:"Boss summoning items",th:"ไอเทมเรียกบอส"},{id:"event_summons",en:"Event summoning items",th:"ไอเทมเรียกกิจกรรม"},{id:"event_items",en:"Event & invasion items",th:"ไอเทมกิจกรรมและการบุกรุก"},{id:"keys",en:"Keys & unlocking items",th:"กุญแจและไอเทมปลดล็อก"},{id:"boss_trophies",en:"Boss trophies",th:"ถ้วยรางวัลบอส"},{id:"trophies",en:"Other trophies",th:"ถ้วยรางวัลอื่นๆ"},{id:"wiring",en:"Wiring & logic",th:"สายไฟและวงจรตรรกะ"},{id:"traps",en:"Traps & hazards",th:"กับดักและอุปกรณ์อันตราย"},
 {id:"coins",en:"Coins & currency",th:"เหรียญและเงินตรา"},{id:"ores",en:"Ores",th:"แร่"},{id:"bars",en:"Bars & ingots",th:"แท่งแร่และแท่งโลหะ"},{id:"gems",en:"Gems & gemstones",th:"อัญมณี"},{id:"plants",en:"Herbs & plants",th:"สมุนไพรและพืช"},{id:"seeds",en:"Seeds & saplings",th:"เมล็ดพันธุ์และกล้าไม้"},{id:"mob_drops",en:"Enemy drops",th:"ของดรอปจากศัตรู"},{id:"crafting_materials",en:"Crafting materials",th:"วัตถุดิบคราฟต์"},
 {id:"blocks",en:"Terrain & building blocks",th:"บล็อกภูมิประเทศและก่อสร้าง"},{id:"platforms",en:"Platforms & stairs",th:"แท่นและบันได"},{id:"walls",en:"Background walls",th:"ผนังฉากหลัง"},{id:"doors",en:"Doors, gates & fences",th:"ประตู รั้ว และประตูกั้น"},{id:"furniture",en:"Furniture & storage",th:"เฟอร์นิเจอร์และที่เก็บของ"},{id:"crafting_stations",en:"Crafting stations",th:"สถานีคราฟต์"},{id:"lighting",en:"Lighting & torches",th:"แสงสว่างและคบเพลิง"},{id:"decorations",en:"Decorations, paintings & banners",th:"ของตกแต่ง ภาพวาด และป้าย"},{id:"statues",en:"Statues",th:"รูปปั้น"},{id:"music",en:"Music boxes & instruments",th:"กล่องเพลงและเครื่องดนตรี"},{id:"other",en:"Other / uncategorized items",th:"ไอเทมอื่นๆ"},
  {id:"class_melee",en:"Melee class",th:"\u0e2d\u0e32\u0e27\u0e38\u0e18\u0e23\u0e30\u0e22\u0e30\u0e1b\u0e23\u0e30\u0e0a\u0e34\u0e14"},{id:"class_ranged",en:"Ranged class",th:"\u0e2d\u0e32\u0e27\u0e38\u0e18\u0e23\u0e30\u0e22\u0e30\u0e44\u0e01\u0e25"},{id:"class_magic",en:"Magic class",th:"\u0e2d\u0e32\u0e27\u0e38\u0e18\u0e40\u0e27\u0e17\u0e21\u0e19\u0e15\u0e23\u0e4c"},{id:"class_summon",en:"Summon class",th:"\u0e2d\u0e32\u0e27\u0e38\u0e18\u0e0b\u0e31\u0e21\u0e21\u0e2d\u0e19"},{id:"class_sentry",en:"Sentry class",th:"\u0e2d\u0e32\u0e27\u0e38\u0e18\u0e1b\u0e49\u0e2d\u0e21\u0e0b\u0e31\u0e21\u0e21\u0e2d\u0e19"},{id:"accessories_all",en:"All accessories",th:"\u0e40\u0e04\u0e23\u0e37\u0e48\u0e2d\u0e07\u0e1b\u0e23\u0e30\u0e14\u0e31\u0e1a\u0e17\u0e31\u0e49\u0e07\u0e2b\u0e21\u0e14"},{id:"ammo_all",en:"All ammunition",th:"\u0e01\u0e23\u0e30\u0e2a\u0e38\u0e19\u0e17\u0e31\u0e49\u0e07\u0e2b\u0e21\u0e14"},{id:"consumables_all",en:"All consumables",th:"\u0e44\u0e2d\u0e40\u0e17\u0e47\u0e21\u0e43\u0e0a\u0e49\u0e2b\u0e21\u0e14"},{id:"placeables_all",en:"All placeables",th:"\u0e44\u0e2d\u0e40\u0e17\u0e47\u0e21\u0e27\u0e32\u0e07\u0e44\u0e14\u0e49\u0e17\u0e31\u0e49\u0e07\u0e2b\u0e21\u0e14"},
];
const INVENTORY_ARMOR_SET_DEFINITIONS=[
 {id:"copper",en:"Copper armor set",th:"ชุดเกราะทองแดง",prefixes:["Copper"]},{id:"tin",en:"Tin armor set",th:"ชุดเกราะดีบุก",prefixes:["Tin"]},{id:"iron",en:"Iron armor set",th:"ชุดเกราะเหล็ก",prefixes:["Iron"]},{id:"lead",en:"Lead armor set",th:"ชุดเกราะตะกั่ว",prefixes:["Lead"]},{id:"silver",en:"Silver armor set",th:"ชุดเกราะเงิน",prefixes:["Silver"]},{id:"tungsten",en:"Tungsten armor set",th:"ชุดเกราะทังสเตน",prefixes:["Tungsten"]},{id:"gold",en:"Gold armor set",th:"ชุดเกราะทอง",prefixes:["Gold"]},{id:"platinum",en:"Platinum armor set",th:"ชุดเกราะแพลทินัม",prefixes:["Platinum"]},
 {id:"wood",en:"Wood armor set",th:"ชุดเกราะไม้",prefixes:["Wood"]},{id:"rich_mahogany",en:"Rich Mahogany armor set",th:"ชุดเกราะไม้มะฮอกกานี",prefixes:["Rich Mahogany"]},{id:"ebonwood",en:"Ebonwood armor set",th:"ชุดเกราะไม้อีบอน",prefixes:["Ebonwood"]},{id:"shadewood",en:"Shadewood armor set",th:"ชุดเกราะไม้เชดวูด",prefixes:["Shadewood"]},{id:"pearlwood",en:"Pearlwood armor set",th:"ชุดเกราะไม้เพิร์ลวูด",prefixes:["Pearlwood"]},{id:"boreal_wood",en:"Boreal Wood armor set",th:"ชุดเกราะไม้โบเรียล",prefixes:["Boreal Wood"]},{id:"palm_wood",en:"Palm Wood armor set",th:"ชุดเกราะไม้ปาล์ม",prefixes:["Palm Wood"]},{id:"ash_wood",en:"Ash Wood armor set",th:"ชุดเกราะไม้แอช",prefixes:["Ash Wood"]},
 {id:"shadow",en:"Shadow armor set",th:"ชุดเกราะชาโดว์",prefixes:["Shadow","Ancient Shadow"]},{id:"crimson",en:"Crimson armor set",th:"ชุดเกราะคริมสัน",prefixes:["Crimson"]},{id:"meteor",en:"Meteor armor set",th:"ชุดเกราะมีทีโอไรต์",prefixes:["Meteor"]},{id:"jungle",en:"Jungle armor set",th:"ชุดเกราะป่า",prefixes:["Jungle"]},{id:"necro",en:"Necro armor set",th:"ชุดเกราะเนโคร",prefixes:["Necro","Ancient Necro"]},{id:"molten",en:"Molten armor set",th:"ชุดเกราะโมลเทน",prefixes:["Molten"]},{id:"cobalt",en:"Cobalt armor set",th:"ชุดเกราะโคบอลต์",prefixes:["Cobalt","Ancient Cobalt"]},{id:"mythril",en:"Mythril armor set",th:"ชุดเกราะมิธริล",prefixes:["Mythril"]},{id:"adamantite",en:"Adamantite armor set",th:"ชุดเกราะอดาแมนไทต์",prefixes:["Adamantite"]},{id:"hallowed",en:"Hallowed armor set",th:"ชุดเกราะฮอลโลว์",prefixes:["Hallowed","Ancient Hallowed"]},
 {id:"frost",en:"Frost armor set",th:"ชุดเกราะฟรอสต์",prefixes:["Frost"]},{id:"palladium",en:"Palladium armor set",th:"ชุดเกราะแพลเลเดียม",prefixes:["Palladium"]},{id:"orichalcum",en:"Orichalcum armor set",th:"ชุดเกราะออริคัลคัม",prefixes:["Orichalcum"]},{id:"titanium",en:"Titanium armor set",th:"ชุดเกราะไทเทเนียม",prefixes:["Titanium"]},{id:"chlorophyte",en:"Chlorophyte armor set",th:"ชุดเกราะคลอโรไฟต์",prefixes:["Chlorophyte"]},{id:"turtle",en:"Turtle armor set",th:"ชุดเกราะเต่า",prefixes:["Turtle"]},{id:"spectre",en:"Spectre armor set",th:"ชุดเกราะสเปกเตอร์",prefixes:["Spectre"]},{id:"shroomite",en:"Shroomite armor set",th:"ชุดเกราะชรูไมต์",prefixes:["Shroomite"]},{id:"beetle",en:"Beetle armor set",th:"ชุดเกราะบีเทิล",prefixes:["Beetle"]},{id:"vortex",en:"Vortex armor set",th:"ชุดเกราะวอร์เท็กซ์",prefixes:["Vortex"]},{id:"nebula",en:"Nebula armor set",th:"ชุดเกราะเนบิวลา",prefixes:["Nebula"]},{id:"solar_flare",en:"Solar Flare armor set",th:"ชุดเกราะโซลาร์แฟลร์",prefixes:["Solar Flare"]},{id:"stardust",en:"Stardust armor set",th:"ชุดเกราะสตาร์ดัสต์",prefixes:["Stardust"]},
 {id:"spooky",en:"Spooky armor set",th:"ชุดเกราะสปูกกี",prefixes:["Spooky"]},{id:"pumpkin",en:"Pumpkin armor set",th:"ชุดเกราะฟักทอง",prefixes:["Pumpkin"]},{id:"bee",en:"Bee armor set",th:"ชุดเกราะผึ้ง",prefixes:["Bee"]},{id:"spider",en:"Spider armor set",th:"ชุดเกราะแมงมุม",prefixes:["Spider"]},{id:"tiki",en:"Tiki armor set",th:"ชุดเกราะทิกิ",prefixes:["Tiki"]},{id:"fossil",en:"Fossil armor set",th:"ชุดเกราะฟอสซิล",prefixes:["Fossil"]},{id:"forbidden",en:"Forbidden armor set",th:"ชุดเกราะต้องห้าม",prefixes:["Forbidden"]},{id:"gladiator",en:"Gladiator armor set",th:"ชุดเกราะกลาดิเอเตอร์",prefixes:["Gladiator"]},{id:"crystal_assassin",en:"Crystal Assassin armor set",th:"ชุดเกราะคริสตัลแอสซาซิน",prefixes:["Crystal Assassin"]},{id:"obsidian_outlaw",en:"Obsidian Outlaw set",th:"ชุดโอบซิเดียนเอาต์ลอว์",prefixes:["Obsidian Outlaw","Obsidian Longcoat","Obsidian Pants"]},{id:"valhalla",en:"Valhalla Knight set",th:"ชุดวาลฮัลลาไนต์",prefixes:["Valhalla Knight"]},{id:"huntress",en:"Huntress set",th:"ชุดฮันเทรส",prefixes:["Huntress"]},{id:"monk",en:"Monk set",th:"ชุดมองค์",prefixes:["Monk"]},{id:"apprentice",en:"Apprentice set",th:"ชุดแอพเพรนทิซ",prefixes:["Apprentice"]},{id:"dark_artist",en:"Dark Artist set",th:"ชุดดาร์กอาร์ทิสต์",prefixes:["Dark Artist"]},{id:"red_riding",en:"Red Riding set",th:"ชุดเรดไรดิง",prefixes:["Red Riding"]},{id:"shinobi",en:"Shinobi Infiltrator set",th:"ชุดชิโนบิอินฟิลเทรเตอร์",prefixes:["Shinobi Infiltrator"]},{id:"plaguebringer",en:"Plaguebringer set",th:"ชุดเพลกบริงเกอร์",prefixes:["Plaguebringer"]},{id:"timeless",en:"Timeless Traveler set",th:"ชุดไทม์เลสทราเวลเลอร์",prefixes:["Timeless Traveler"]},{id:"floret",en:"Floret Protector set",th:"ชุดฟลอเร็ตโปรเทกเตอร์",prefixes:["Floret Protector"]},{id:"capricorn",en:"Capricorn set",th:"ชุดแคปริคอร์น",prefixes:["Capricorn"]}
];
const INVENTORY_ORE_SET_DEFINITIONS=[
 {id:"copper",en:"Copper material set",th:"เซ็ตทองแดง",prefixes:["Copper","True Copper"]},{id:"tin",en:"Tin material set",th:"เซ็ตดีบุก",prefixes:["Tin"]},{id:"iron",en:"Iron material set",th:"เซ็ตเหล็ก",prefixes:["Iron"]},{id:"lead",en:"Lead material set",th:"เซ็ตตะกั่ว",prefixes:["Lead"]},{id:"silver",en:"Silver material set",th:"เซ็ตเงิน",prefixes:["Silver"]},{id:"tungsten",en:"Tungsten material set",th:"เซ็ตทังสเตน",prefixes:["Tungsten"]},{id:"gold",en:"Gold material set",th:"เซ็ตทอง",prefixes:["Gold"]},{id:"platinum",en:"Platinum material set",th:"เซ็ตแพลทินัม",prefixes:["Platinum"]},{id:"demonite",en:"Demonite / Shadow set",th:"เซ็ตดีมอนไนต์ / ชาโดว์",prefixes:["Demonite","Shadow"],extraNames:["Light's Bane","Demon Bow","Shadow Scale"]},{id:"crimtane",en:"Crimtane / Crimson set",th:"เซ็ตคริมเทน / คริมสัน",prefixes:["Crimtane","Crimson"],extraNames:["Blood Butcherer","Tendon Bow","Flesh Grinder"]},{id:"meteorite",en:"Meteorite material set",th:"เซ็ตมีทีโอไรต์",prefixes:["Meteorite","Meteor"],extraNames:["Meteorite","Space Gun","Meteor Shot"]},{id:"hellstone",en:"Hellstone / Molten set",th:"เซ็ตเฮลล์สโตน / โมลเทน",prefixes:["Hellstone","Molten"],extraNames:["Hellstone"]},{id:"cobalt",en:"Cobalt material set",th:"เซ็ตโคบอลต์",prefixes:["Cobalt","Ancient Cobalt"]},{id:"palladium",en:"Palladium material set",th:"เซ็ตแพลเลเดียม",prefixes:["Palladium"]},{id:"mythril",en:"Mythril material set",th:"เซ็ตมิธริล",prefixes:["Mythril"]},{id:"orichalcum",en:"Orichalcum material set",th:"เซ็ตออริคัลคัม",prefixes:["Orichalcum"]},{id:"adamantite",en:"Adamantite material set",th:"เซ็ตอดาแมนไทต์",prefixes:["Adamantite"]},{id:"titanium",en:"Titanium material set",th:"เซ็ตไทเทเนียม",prefixes:["Titanium"]},{id:"hallowed",en:"Hallowed material set",th:"เซ็ตฮอลโลว์",prefixes:["Hallowed","Ancient Hallowed"]},{id:"chlorophyte",en:"Chlorophyte material set",th:"เซ็ตคลอโรไฟต์",prefixes:["Chlorophyte"],extraNames:["Chlorophyte"]},{id:"shroomite",en:"Shroomite material set",th:"เซ็ตชรูไมต์",prefixes:["Shroomite"]},{id:"spectre",en:"Spectre material set",th:"เซ็ตสเปกเตอร์",prefixes:["Spectre"]},{id:"luminite",en:"Luminite & lunar armor sets",th:"เซ็ตลูมิไนต์และเกราะจันทรา",prefixes:["Luminite","Solar Flare","Nebula","Vortex","Stardust"],extraNames:["Luminite"]}
];
let INVENTORY_ITEM_CATEGORIES=INVENTORY_BASE_CATEGORIES.concat(
 INVENTORY_ARMOR_SET_DEFINITIONS.map(s=>({id:"armor_set_"+s.id,en:s.en,th:s.th})),
 INVENTORY_ORE_SET_DEFINITIONS.map(s=>({id:"ore_set_"+s.id,en:s.en,th:s.th}))
);
const INVENTORY_CATEGORY_ALIASES={throwing_knives:"daggers"};
const INVENTORY_CATEGORY_GROUPS=[
 {id:"weapons",en:"Weapons & combat",th:"อาวุธและการต่อสู้",iconId:24,categories:["short_swords","swords","daggers","knives","fists","spears","yoyos","flails","boomerangs","whips","bows","guns","launchers","throwing_weapons","magic_books","magic_staves","magic_rods","magic_wands","magic_scepters","magic_guns","magic_misc","summon_minions","summon_sentries","unique_weapons","class_melee","class_ranged","class_magic","class_summon","class_sentry"]},
 {id:"tools",en:"Tools & fishing",th:"เครื่องมือและการตกปลา",iconId:3509,categories:["pickaxes","drills","axes","chainsaws","hammers","fishing_rods","bug_nets","paint_tools","wiring_tools","utility_tools","fishing_bait","fishing_equipment","golf_clubs","golf_equipment","teleport_tools"]},
 {id:"ammo",en:"Ammunition & explosives",th:"กระสุนและวัตถุระเบิด",iconId:40,categories:["arrows","bullets","rockets","darts","explosive_ammo","special_ammo","ammo_all"]},
 {id:"armor",en:"Armor & accessories",th:"ชุดเกราะและเครื่องประดับ",iconId:89,categories:["armor_head","armor_body","armor_legs","vanity","boss_masks","wings","boots","balloons","shields","hooks","accessory_combat","accessory_melee","accessory_ranged","accessory_magic","accessory_summon","accessory_yoyo","accessory_defense","accessory_fishing","accessory_building","accessory_economy","accessory_mobility","accessory_info","vanity_accessories","accessory_utility","accessories_all"]},
 {id:"creatures",en:"Creatures & transportation",th:"สัตว์และพาหนะ",iconId:3628,categories:["pets","light_pets","mounts","minecarts","critters","kites","fishing_catches"]},
 {id:"consumables",en:"Consumables & dyes",th:"ของใช้และสีย้อม",iconId:28,categories:["food","healing","mana","buff_potions","utility_potions","flasks","dyes","hair_dyes","consumables_all"]},
 {id:"boss_events",en:"Bosses, loot & events",th:"บอส ถุงสมบัติ และกิจกรรม",iconId:43,categories:["boss_bags","loot_bags","crates","boss_summons","event_summons","event_items","keys","boss_trophies","trophies","wiring","traps"]},
 {id:"materials",en:"Materials & resources",th:"วัสดุและทรัพยากร",iconId:12,categories:["coins","ores","bars","gems","plants","seeds","mob_drops","crafting_materials"]},
 {id:"building",en:"Building & furniture",th:"ก่อสร้างและเฟอร์นิเจอร์",iconId:36,categories:["blocks","platforms","walls","doors","furniture","crafting_stations","lighting","decorations","statues","music","placeables_all"]},
 {id:"armor_sets",en:"Armor sets",th:"เซ็ตชุดเกราะ",iconId:89,categories:INVENTORY_ARMOR_SET_DEFINITIONS.map(s=>"armor_set_"+s.id)},
 {id:"ore_sets",en:"Ore & material sets",th:"เซ็ตแร่และวัสดุตามชุด",iconId:12,categories:INVENTORY_ORE_SET_DEFINITIONS.map(s=>"ore_set_"+s.id)},
 {id:"misc",en:"Other",th:"อื่น ๆ",iconId:75,categories:["other"]}
];
const INVENTORY_ACCESSORY_SLOTS=["faceSlot","neckSlot","frontSlot","handOnSlot","handOffSlot","shieldSlot","shoeSlot","waistSlot","wingSlot","backSlot","balloonSlot"];
function inventoryCategoryFor(item){
 const name=String(item?.name||"").toLowerCase();
 const key=String(item?.key||"").toLowerCase();
 const has=(re)=>re.test(name)||re.test(key);
 const armorPiece=item?.head!=null||item?.body!=null||item?.legs!=null;
 if(has(/music box|otherworldly music box/))return "music";
 if(has(/monolith/))return "decorations";
 if(has(/golf ball/))return "golf_equipment";
 if(has(/fishing bobber/))return "fishing_equipment";
 if(has(/guide voodoo doll/))return "boss_summons";
 if(armorPiece&&/^(gold crown|platinum crown|hallowed crown|gold fish bowl|bee hat|bee shirt|bee pants|pumpkin mask|pumpkin shirt|pumpkin pants)$/.test(name))return "vanity";
 const belongsToArmorSet=INVENTORY_ARMOR_SET_DEFINITIONS.some(set=>set.prefixes.some(prefix=>name.startsWith(prefix.toLowerCase()+" ")||name===prefix.toLowerCase()));
 if(armorPiece&&belongsToArmorSet){if(item?.head!=null)return "armor_head";if(item?.body!=null)return "armor_body";return "armor_legs";}
 if(has(/treasure bag|boss bag/))return "boss_bags";
 if(has(/goodie bag|presents?$/)||has(/defender's crate/))return "loot_bags";
 if(has(/crate$|lock box/))return "crates";
 if(has(/^(dynamite fish|fishron)$/))return "fishing_catches";
 if(has(/rainbow crystal staff|explosive trap rod|explosive trap cane|explosive trap staff/))return "summon_sentries";
 if(has(/^(amethyst|topaz|sapphire|emerald|ruby|diamond|amber) staff$/))return "magic_staves";
 if(has(/ladybug minecart/))return "minecarts";
 if(has(/boss.*mask|twins mask|(?:king slime|eye of cthulhu|eater of worlds|brain of cthulhu|queen bee|skeletron|wall of flesh|destroyer|the twins|skeletron prime|plantera|golem|duke fishron|lunatic cultist|moon lord|empress of light|queen slime|deerclops|betsy).*mask/))return "boss_masks";
 if(has(/trophy$|relic$/)&&has(/king slime|eye of cthulhu|eater of worlds|brain of cthulhu|queen bee|skeletron|wall of flesh|destroyer|twins|plantera|golem|duke fishron|cultist|moon lord|empress|queen slime|deerclops|betsy|retinazer|spazmatism|mourning wood|pumpking|ice queen|santa.?nk1|everscream|martian saucer|flying dutchman|dark mage|ogre/))return "boss_trophies";
 if(item?.isFood===true)return "food";
 if(has(/bait$/)||has(/enchanted nightcrawler|truffle worm|master bait|journeyman bait|apprentice bait|ladybug|glowworm/))return "fishing_bait";
 if(item?.isCritter===true)return "critters";
 if(item?.isMount===true)return has(/minecart|mine cart/)? "minecarts":"mounts";
 if(item?.isKite===true||has(/kite$/))return "kites";
 if(has(/light pet|fairy bell|magic lantern|shadow orb|crimson heart|wisp in a bottle|suspicious looking tentacle|flickerwick|lilith's necklace/))return "light_pets";
 if(has(/pet|companion|puppy|kitten|lizard egg|parrot cracker|dragon egg|tiki totem|baby .*|seedling|zephyr fish|cattiva|foxparks/))return "pets";
 if(/^(copper|silver|gold|platinum) coin$|defender medal/.test(name))return "coins";
 if(has(/^(bug net|golden bug net|lavaproof bug net)$/))return "bug_nets";
 if(has(/paintbrush|paint roller|paint scraper/))return "paint_tools";
 if(has(/wire cutter|grand design|mechanic.s rod|wrench/))return "wiring_tools";
 if(has(/fisher of souls|fleshcatcher|chum caster|fishing pole|fishing rod/))return "fishing_rods";
 if(has(/golf club/))return "golf_clubs";
 if(has(/rod of discord|rod of harmony/))return "teleport_tools";
 if(item?.wingSlot!=null)return "wings";
 if(item?.shoeSlot!=null)return "boots";
 if(item?.balloonSlot!=null)return "balloons";
 if(item?.shieldSlot!=null)return "shields";
 if(has(/grappling hook|hook$/)||has(/hook of|thorn hook|bat hook|web slinger|skeletron hand|ivy whip|dual hook|fishron|lunar hook|anti-gravity hook/))return "hooks";
 if(armorPiece&&has(/meteor suit|tuxedo|plumber|archaeologist|ninja|familiar|clown|robe|princess|witch dress|bride of|kimono|mermaid|fish costume|martian costume|cenx.s dress|wedding dress|tax collector.s suit|fallen tuxedo|riding dress|huntress.s wig|dark artist|solar cultist|lunar cultist|pharaoh.s robe|forbidden robes|apprentice.s robe|maid dress|country club|graduation gown|swimsuit|swimshort|pretty pink|gentleman.s|funeral coat|victorian goth|raynbro|wedding veil|star princess dress|^bee (hat|shirt|pants)$|^pumpkin (mask|shirt|pants)$|^(gold|platinum|hallowed) crown$|^gold fish bowl$/))return "vanity";
 if(armorPiece){
  if(item?.head!=null)return "armor_head";
  if(item?.body!=null)return "armor_body";
  return "armor_legs";
 }
 if(has(/pygmy necklace|hercules beetle|necromantic scroll|papyrus scarab|summoner emblem|hive pack|spore sac/))return "accessory_summon";
 if(has(/sorcerer emblem|mana flower|mana regeneration band|mana cloak|magic cuffs|celestial cuffs|celestial magnet|celestial emblem|arcane flower|magnet flower|band of starpower/))return "accessory_magic";
 if(has(/ranger emblem|sniper scope|rifle scope|magic quiver|molten quiver|stalker.s quiver|phoenix quiver/))return "accessory_ranged";
 if(has(/warrior emblem|berserker.s glove|feral claws|titan glove|power glove|mechanical glove|fire gauntlet|flesh knuckles|shark tooth necklace|stinger necklace/))return "accessory_melee";
 if(has(/yoyo glove|yoyo bag|string$|counterweight|magic string|strung counterweight/))return "accessory_yoyo";
 if(has(/high test fishing line|angler earring|tackle box|fish finder|angler tackle bag|lavaproof tackle bag/))return "accessory_fishing";
 if(has(/toolbelt|brick layer|extendo grip|paint sprayer|portable cement mixer|architect gizmo pack|guide to plant fiber cordage|presserator|hand of creation|ancient chisel|mechanical ruler|toolbox/))return "accessory_building";
 if(has(/discount card|lucky coin|coin ring|greedy ring|gold ring|diamond ring/))return "accessory_economy";
 if(has(/band of regeneration|cross necklace|charm of myths|star cloak|star veil|honey comb|bee cloak|moon shell|moon charm|shackle|obsidian skull|diving gear|arctic diving gear|hand warmer|adhesive bandage|armor polish|bezoar|blindfold|fast clock|megaphone|nazar|vitamins|ankh charm|armor bracing|medicated bandage|the plan|countercurse mantra|pocket mirror|reflective shades|magma skull|molten skull rose|obsidian skull rose|shiny stone|sweetheart necklace|jellyfish necklace|panic necklace|crossed heart necklace|seraph necklace|lava charm|molten charm/))return "accessory_defense";
 if(has(/angel halo|jungle rose|ginger beard|crimson cloak|mysterious cape|red cape|winter cape|hunter cloak|prince cape|chromatic cloak|luna.s runic pixie cloak|yoraiz0r.s scowl|leinfors. luxury shampoo|critter shampoo|dog tail|fox tail|lizard tail|bunny tail|gentleman.s beard|gentleman.s long beard|gentleman.s magnificent beard|fake unicorn horn|bone helm|chicken charm|cat chime|dog collar|turkey wattle necklace|cow bell|goat.s tuft|crow.s beak|fairy choker|welding mask|fpv goggles|chippy.s headband/))return "vanity_accessories";
 if(item?.isAccessory===true||INVENTORY_ACCESSORY_SLOTS.some(k=>item?.[k]!=null)){

  if(has(/lucky horseshoe|obsidian horseshoe|climbing claws|shoe spikes|black belt|tabi|frog leg|frog webbing|frog gear|fart in a jar|magiluminescence|inner tube|soaring insignia|anklet|aglet|cloud in a bottle|blizzard in a bottle|sandstorm in a bottle|tsunami in a bottle|bundle of balloons|gravity globe|rocket boots|hermes boots|flurry boots|sailfish boots/))return "accessory_mobility";
  if(has(/compass|depth meter|watch|gps|cell phone|pda|radar|lifeform analyzer|metal detector|fisherman's pocket guide|weather radio|sextant|stopwatch|dps meter|tally counter|treasure magnet/))return "accessory_info";
  if(has(/shield|worm scarf|brain of confusion|frozen turtle shell|berserker's glove|fire gauntlet|mechanical glove|power glove|avenger emblem|destroyer emblem|sniper scope|recon scope|putrid scent|stinger necklace/))return "accessory_combat";
  return "accessory_utility";
 }
 if(has(/arrow|endless quiver/))return "arrows";
 if(has(/bullet|musket ball|endless musket pouch/))return "bullets";
 if(has(/rocket|snowman cannon ammo|celebration mk|cluster rocket/))return "rockets";
 if(has(/dart ammo|poison dart|crystal dart|ichor dart|cursed dart/))return "darts";
 if(has(/grenade|bomb|dynamite|explosive|sticky bomb|bouncy bomb|scarab bomb|party bullet|beenade/))return "explosive_ammo";
 if(has(/^(gel|green solution|blue solution|purple solution|dark blue solution|red solution|flare|blue flare|red flare|green flare|stake|nail|snowball|confetti|candy corn|stynger bolt|exploding jack o lantern)$/))return "special_ammo";
 if(has(/flask of/))return "flasks";
 if(has(/healing potion|lesser healing|greater healing|super healing|restoration potion|honeyfin|strange brew/))return "healing";
 if(has(/mana potion|lesser mana|greater mana|super mana|magic power potion/))return "mana";
 if(has(/potion|elixir/)){
  if(has(/night owl|spelunker|hunter|danger sense|shine|invisibility|water walking|gills|featherfall|gravitation|flipper|mining|builder|calming|archaeologist|teleportation|recall|wormhole|return|battle potion|sonar potion|crate potion|fishing potion/))return "utility_potions";
  return "buff_potions";
 }
 if(has(/hair dye/))return "hair_dyes";
 if(has(/dye/)&&!has(/dye vat/))return "dyes";
 if(has(/key|key mold|temple key|shadow key|golden key|frozen key|jungle key|corruption key|crimson key|hallowed key|desert key/))return "keys";
 if(has(/worm food|suspicious looking eye|mechanical eye|mechanical skull|mechanical worm|bloody spine|abeemination|celestial sigil|deer thing|gelatin crystal|prismatic lacewing/))return "boss_summons";
 if(has(/pumpkin moon medallion|naughty present|snow globe|solar tablet|goblin battle standard|pirate map|old one's army|eternia crystal|bloody tear|martian distress beacon/))return "event_summons";
 if(has(/cultist|martian probe|pumpkin moon|frost moon|blood moon|solar eclipse|pirate invasion|goblin invasion|old one's army/))return "event_items";
 if(has(/wire|actuator|pressure plate|logic gate|logic sensor|switch|lever|timer|wrench|wire cutter|mechanic's rod/))return "wiring";
 if(has(/trap|boulder|spiky ball|flame trap|spear trap|dart trap|super dart trap|geyser|land mine/))return "traps";
 if(has(/minecart|mine cart/))return "minecarts";
 if(has(/kite/))return "kites";
 if(has(/^(meteorite|hellstone|luminite|chlorophyte)$/)||has(/ore$/))return "ores";
 if(has(/bar$/))return "bars";
 if(has(/amethyst|topaz|sapphire|emerald|ruby|diamond|amber|gemcorn/))return "gems";
 if(has(/seed|acorn|herb seeds|daybloom seeds|moonglow seeds|blinkroot seeds|deathweed seeds|waterleaf seeds|fireblossom seeds|shiverthorn seeds|sapling|grass seeds/))return "seeds";
 if(has(/daybloom|moonglow|blinkroot|deathweed|waterleaf|fireblossom|shiverthorn|mushroom|cactus|bamboo|coral|seaweed|vine|flower/))return "plants";
 if(item?.isRackable===true){
  if(has(/^bone$/))return "crafting_materials";
  if(has(/^(bass|trout|salmon|atlantic cod|tuna|red snapper|neon tetra|armored cavefish|damselfish|crimson tigerfish|frost minnow|princess fish|golden carp|specular fish|prismite|variegated lardfish|flarefin koi|double cod|obsidifish|shrimp|chaos fish|ebonkoi|hemopiranha|rockfish|stinkfish|batfish|bumblebee tuna|catfish|cloudfish|cursedfish|dirtfish|eater of plankton|fallen starfish|the fish of cthulhu|fishotron|harpyfish|hungerfish|ichorfish|jewelfish|mirage fish|mutant flinxfin|pengfish|pixiefish|spiderfish|tundra trout|unicorn fish|guide voodoo fish|wyverntail|zombie fish|amanita fungifin|angelfish|bloody manowar|bonefish|bunnyfish|cap.n tunabeard|clownfish|demonic hellfish|derpfish|infected scabbardfish|mudfish|slimefish|tropical barracuda|scarab fish|scorpio fish|flounder|rock lobster)$/))return "fishing_catches";
  if(has(/golf club/))return "golf_clubs";
  if(has(/rod of discord|rod of harmony/))return "teleport_tools";
  if(has(/ruler|gravedigger.s shovel/))return "utility_tools";
  if(has(/pickaxe|reaver shark|sawtooth shark|picksaw|shroomite digging claw|drax/))return "pickaxes";
  if(has(/drill/))return "drills";
  if(has(/chainsaw/))return "chainsaws";
  if(has(/possessed hatchet/))return "axes";
  if(has(/axe/))return "axes";
  if(has(/hammer|hamaxe|pwnhammer|the breaker|hammush|flesh grinder/))return "hammers";
  if(has(/fishing pole|fishing rod|fisher of souls|fleshcatcher|chum caster/))return "fishing_rods";
  if(has(/bug net/))return "bug_nets";
  if(has(/paintbrush|paint roller|paint scraper/))return "paint_tools";
  if(has(/wire cutter|wrench|actuation rod|mechanic's rod/))return "wiring_tools";
  if(has(/staff of regrowth|clentaminator|terraformer|bucket|sickle|umbrella|breathing reed|ruler|gravedigger.s shovel/))return "utility_tools";
  if(has(/throwing knife|poisoned knife|bone throwing knife/))return "daggers";
  if(has(/frost daggerfish/))return "throwing_weapons";
  if(has(/vampire knives/))return "daggers";
  if(has(/magic dagger|dagger/))return "daggers";
  if(has(/chain knife|flying knife|shadowflame knife|psycho knife/))return "knives";
  if(has(/glove|baghnakh|fist|purple clubberfish|slap hand/))return "fists";
  if(has(/whip/))return "whips";
  if(has(/yoyo|cascade|\bchik\b|code 1|code 2|the eye of cthulhu|amarok|hel-fire|kraken|rally|yelets|format:c|gradient|valor|terrarian/))return "yoyos";
  if(has(/boomerang|chakram|flamarang|light disc|bananarang|scourge of the corruptor|shroomerang|flairoon|trimarang|hive-five|sergeant united shield/))return "boomerangs";
  if(has(/flail|mace|ball and chain|ball o. hurt|blue moon|sunfury|dao of pow|blood lust cluster|the meatball|anchor|chain guillotines|solar eruption/))return "flails";
  if(has(/spear|lance|glaive|halberd|trident|harpoon|cobalt naginata|palladium pike|chlorophyte partisan|the rotted fork|north pole|daybreak|swordfish/))return "spears";
  if(has(/shortsword/))return "short_swords";
  if(has(/light.s bane|starfury|muramasa|night.s edge|excalibur|frostbrand|blood butcherer|bee keeper|zombie arm|bloody machete|influx waver|meowmere|star wrath|flymeal|terragrim|gladius|starlight|zenith|tentacle spike|ham bat|bat bat|waffle.s iron|killing deck|glacier fang|arkhalis/))return "swords";
  if(has(/bow|repeater|molten fury|the bee.s knees|tsunami|phantasm|eventide/))return "bows";
  if(has(/gun|pistol|rifle|shotgun|minishark|megashark|musket|uzi|sniper|revolver|handgun|phoenix blaster|the undertaker|boomstick|venus magnum|s.d.m.g.|red ryder|elf melter|gatligator|xenopopper|vortex beater|onyx blaster|pew-matic horn|flamethrower|blowpipe|toxikarp/))return "guns";
  if(has(/launcher|cannon|rocket|stynger/))return "launchers";
  if(has(/shuriken|javelin|throwing|grenade|bomb|holy water|unholy water|rotten egg|star anise|molotov cocktail|paper airplane|mud ball|snowball/))return "throwing_weapons";
  if(has(/sentry|queen spider|staff of the frost hydra|ballista|flameburst|lightning aura|explosive trap staff|explosive trap|lunar portal staff|rainbow crystal staff|houndius shootius|mushroom staff/))return "summon_sentries";
  if(has(/pygmy staff|slime staff|hornet staff|imp staff|spider staff|pirate staff|optic staff|raven staff|xeno staff|tempest staff|deadly sphere staff|stardust (cell|dragon) staff|sanguine staff|blade staff|desert tiger staff|flinx staff|abigail.s flower|finch staff|vampire frog staff|barnacle staff/))return "summon_minions";
  if(has(/sleepy octopod|sky dragon.s fury/))return "unique_weapons";
  if(has(/water bolt|book of skulls|crystal storm|cursed flames|golden shower|razorblade typhoon|tome of infinite wisdom|lunar flare book|lunarflarebook|lunar flare/))return "magic_books";
  if(has(/ice rod|crimson rod|nimbus rod/))return "magic_rods";
  if(has(/wand of sparking|wand of frosting/))return "magic_wands";
  if(has(/aqua scepter|bat scepter|resonance scepter/))return "magic_scepters";
  if(has(/space gun|laser rifle|zapinator|laser machinegun|charged blaster cannon|blaster cannon|heat ray|last prism|nebula blaze|nebula arcanum/))return "magic_guns";
  if(has(/staff/))return "magic_staves";
  if(has(/demon scythe|magic missile|flamelash|flower of fire|flower of frost|nimbus rod|magnet sphere|crystal serpent|unholy trident|rainbow rod|inferno fork|shadowbeam|toxic flask|life drain|soul drain|shadowflame hex doll|medusa head|spirit flame|sky fracture|blood water|vilethorn|nettle burst|leaf blower|razorpine|betsy.s wrath|stellar tune|weather pain|blood thorn|sleepy octopod|sky dragon.s fury|thunder zapper|lunar flare/))return "magic_misc";
  if(has(/wand|scepter|sceptre/))return "magic_wands";
  if(has(/sword|blade|katana|cutlass|saber|sabre|classy cane/))return "swords";
  if(has(/magic|spell|crystal/))return "magic_misc";
  return "unique_weapons";
 }
 if(item?.createWall!=null)return "walls";
 if(item?.createTile!=null){
  if(has(/platform|stair/))return "platforms";
  if(has(/door|gate|fence/))return "doors";
  if(has(/work bench|anvil|furnace|forge|loom|sawmill|workshop|alchemy table|dye vat|tinker's workshop|tinkerer's workshop|crystal ball|heavy work bench|table saw|cooking pot|keg|extractinator|autohammer|ancient manipulator|bookcase|imbuing station/))return "crafting_stations";
  if(has(/torch|candle|candelabra|lamp|lantern|chandelier|sconce|campfire|fireplace|brazier|light/))return "lighting";
  if(has(/trophy$/))return "trophies";
  if(has(/statue/))return "statues";
  if(has(/music box|piano|organ|drum|guitar|bell/))return "music";
  if(has(/painting|banner|mannequin|womannequin|rack|weapon rack|item frame|display|vase|sign|scarecrow|confetti/))return "decorations";
  if(has(/chest|safe|piggy bank|dresser|barrel|trash can|void vault|defender's forge|bed|chair|sofa|couch|table|toilet|sink|bathtub|clock|throne|bench|bookcase|bookshelf|piano|bowl|mug|bottle/))return "furniture";
  return "blocks";
 }
 if(has(/bait$/))return "fishing_bait";
 if(has(/^(bass|trout|salmon|atlantic cod|tuna|red snapper|neon tetra|armored cavefish|damselfish|crimson tigerfish|frost minnow|princess fish|golden carp|specular fish|prismite|variegated lardfish|flarefin koi|double cod|obsidifish|shrimp|chaos fish|ebonkoi|hemopiranha|rockfish|stinkfish|batfish|bumblebee tuna|catfish|cloudfish|cursedfish|dirtfish|eater of plankton|fallen starfish|the fish of cthulhu|fishotron|harpyfish|hungerfish|ichorfish|jewelfish|mirage fish|mutant flinxfin|pengfish|pixiefish|spiderfish|tundra trout|unicorn fish|guide voodoo fish|wyverntail|zombie fish|amanita fungifin|angelfish|bloody manowar|bonefish|bunnyfish|cap.n tunabeard|clownfish|demonic hellfish|derpfish|infected scabbardfish|mudfish|slimefish|tropical barracuda|scarab fish|scorpio fish|flounder|rock lobster)$/))return "fishing_catches";
 if(has(/gel|bone|feather|silk|lens|spore|shard|fragment|essence|soul|scale|tooth|stinger|leather|cloth|web|fallen star|crystal|chain|tissue sample|shadow scale|tattered cloth|antlion mandible|ectoplasm|beetle husk|vertebra|rotten chunk|black lens|spider fang/))return "mob_drops";
 if(item?.isRackable===false&&item?.createTile==null&&item?.createWall==null)return "other";
 return "crafting_materials";
}
function inventorySetMatches(item,definition,isArmor){
 const name=String(item?.name||"").toLowerCase();
 if(isArmor&&item?.head==null&&item?.body==null&&item?.legs==null)return false;
 if(isArmor&&/^(gold crown|platinum crown|hallowed crown|gold fish bowl|bee hat|bee shirt|bee pants|pumpkin mask|pumpkin shirt|pumpkin pants)$/.test(name))return false;
 if(isArmor&&/banner|trophy|relic/i.test(name))return false;
 if(!isArmor&&/banner|trophy|relic|lock box/i.test(name))return false;
 if(!isArmor&&definition.extraNames?.some(x=>x.toLowerCase()===name))return true;
 return definition.prefixes.some(prefix=>{
  const p=prefix.toLowerCase();
  if(!name.startsWith(p+" ")&&!name.startsWith(p+"'")&&name!==p)return false;
  if(isArmor)return true;
  return (item?.head!=null||item?.body!=null||item?.legs!=null||item?.isRackable===true||item?.createTile!=null)&&/ore|bar|helmet|greaves|chainmail|shortsword|broadsword|sword|pickaxe|axe|hammer|drill|chainsaw|headgear|breastplate|mask|leggings|plate mail|scalemail|armor|molten|spectre|shroomite|luminite|fragment/.test(name);
 });
}
function inventoryConfigureTerrasavrTree(data){
 inventoryTerrasavrTree=Array.isArray(data?.nodes)?data.nodes:(Array.isArray(data)?data:[]);
 inventoryTerrasavrLeaves=[];inventoryTerrasavrNodeById=new Map();
 const allCategories=INVENTORY_BASE_CATEGORIES.concat(INVENTORY_ARMOR_SET_DEFINITIONS.map(s=>({id:"armor_set_"+s.id,en:s.en,th:s.th})),INVENTORY_ORE_SET_DEFINITIONS.map(s=>({id:"ore_set_"+s.id,en:s.en,th:s.th})));
 const categoryMap=new Map(allCategories.map(category=>[category.id,category]));
 const walk=node=>{if(node?.type==="group"){for(const child of node.nodes||[])walk(child);return;}if(!node?.id)return;inventoryTerrasavrLeaves.push(node);inventoryTerrasavrNodeById.set(node.id,node);if(!node.legacy)categoryMap.set(node.id,{id:node.id,en:node.name,th:node.name});};
 for(const node of inventoryTerrasavrTree)walk(node);
 INVENTORY_ITEM_CATEGORIES=Array.from(categoryMap.values());
}
function inventoryTerrasavrMatches(item,node){
 const filter=node?.filter;if(!filter)return false;
 if(filter==="id_range"){const id=Number(item?.id);return id>=Number(node.rangeStart)&&id<=Number(node.rangeEnd);}
 const name=String(item?.name||"").toLowerCase();
 const tags=Array.isArray(item?.categoryTags)?item.categoryTags:[];
 const hasTag=tag=>tags.includes(tag);
 const primary=inventoryPrimaryCategoryById.get(Number(item?.id))||inventoryCategoryFor(item);
 switch(filter){
  case "mounts":return hasTag("mounts")||primary==="mounts";
  case "potion_regeneration":return /potion$/.test(name)&&/(regeneration|healing|mana|restoration)/.test(name);
  case "potion_effects":return /potion$/.test(name)&&!/(regeneration|healing|mana|restoration)/.test(name)&&Number(item?.id)!==678;
  case "melee":return hasTag("class_melee");
  case "ranged":return hasTag("class_ranged");
  case "magic":return hasTag("class_magic");
  case "summon":return hasTag("class_summon")&&!hasTag("class_sentry")&&!/whip/.test(name);
  case "summon_whips":return hasTag("class_summon")&&/whip/.test(name);
  case "sentry":return hasTag("class_sentry")||primary==="summon_sentries";
  case "armor":return hasTag("armor_head")||hasTag("armor_body")||hasTag("armor_legs")||primary==="armor_head"||primary==="armor_body"||primary==="armor_legs";
  case "accessories":return hasTag("accessories_all")||primary.startsWith("accessory_");
  case "vanity":return primary==="vanity"||primary==="vanity_accessories";
  case "head_slot":return hasTag("armor_head")||primary==="armor_head";
  case "body_slot":return hasTag("armor_body")||primary==="armor_body";
  case "leg_slot":return hasTag("armor_legs")||primary==="armor_legs";
  case "dyes":return /dye$/.test(name)||primary==="dyes"||primary==="hair_dyes";
  case "wings":return primary==="wings"||hasTag("wings");
  case "pickaxes":case "axes":case "hammers":case "fishing_rods":case "placeable":case "walls":return primary===filter||(filter==="placeable"&&(item?.createTile!=null||hasTag("placeables_all"))&&item?.createWall==null)||(filter==="walls"&&item?.createWall!=null);
  default:return false;
 }
}
function inventoryCategoryMatches(item,id){
 if(id==="all")return true;
 if(inventoryCategoryIndex)return inventoryCategoryIndex.get(id)?.has(Number(item?.id))||false;
 if(inventoryCategoryFor(item)===id)return true;
 if(id.startsWith("armor_set_")){const set=INVENTORY_ARMOR_SET_DEFINITIONS.find(s=>"armor_set_"+s.id===id);return !!set&&inventorySetMatches(item,set,true);}
 if(id.startsWith("ore_set_")){const set=INVENTORY_ORE_SET_DEFINITIONS.find(s=>"ore_set_"+s.id===id);return !!set&&inventorySetMatches(item,set,false);}
 const node=inventoryTerrasavrNodeById.get(id);return !!node&&inventoryTerrasavrMatches(item,node);
}
function buildInventoryCategoryIndex(){
 const index=new Map(INVENTORY_ITEM_CATEGORIES.map(category=>[category.id,new Set()]));
 const iconIds=new Map();
 const primaryCategoryById=new Map();
 for(const node of inventoryTerrasavrLeaves){if(node.icon&&byId.has(Number(node.icon)))iconIds.set(node.id,Number(node.icon));}
 const register=(categoryId,itemId)=>{const categoryItems=index.get(categoryId);if(!categoryItems)return;categoryItems.add(itemId);if(!iconIds.has(categoryId)){iconIds.set(categoryId,itemId);}};
 for(const item of items){
  const itemId=Number(item?.id);if(!Number.isFinite(itemId))continue;
  register("all",itemId);const primary=inventoryCategoryFor(item);primaryCategoryById.set(itemId,primary);register(primary,itemId);
  for(const categoryId of Array.isArray(item.categoryTags)?item.categoryTags:[])register(INVENTORY_CATEGORY_ALIASES[categoryId]||categoryId,itemId);
  if(item.head!=null||item.body!=null||item.legs!=null){for(const set of INVENTORY_ARMOR_SET_DEFINITIONS){if(inventorySetMatches(item,set,true))register("armor_set_"+set.id,itemId);}}
  for(const set of INVENTORY_ORE_SET_DEFINITIONS){if(inventorySetMatches(item,set,false))register("ore_set_"+set.id,itemId);}
 }
 inventoryPrimaryCategoryById=primaryCategoryById;
 for(const node of inventoryTerrasavrLeaves){
  if(node.legacy)continue;
  for(const rawId of node.items||[]){const itemId=Number(rawId);if(itemId>0&&byId.has(itemId))register(node.id,itemId);}
  if(node.filter){for(const item of items){if(inventoryTerrasavrMatches(item,node))register(node.id,Number(item.id));}}
 }
 inventoryCategoryIndex=index;
 inventoryCategoryCounts=new Map(INVENTORY_ITEM_CATEGORIES.map(category=>[category.id,index.get(category.id)?.size||0]));
 inventoryCategoryIconIds=iconIds;
}
function inventoryCategoryIconId(id){return Number(inventoryCategoryIconIds?.get(id))||0;}
function inventoryGroupIconId(group){return group.categories.map(inventoryCategoryIconId).find(Boolean)||75;}
function inventoryTerrasavrLeafIds(node,out=new Set()){
 if(node?.type==="group"){for(const child of node.nodes||[])inventoryTerrasavrLeafIds(child,out);return out;}
 for(const id of inventoryCategoryIndex?.get(node?.id)||[])out.add(id);return out;
}
function inventoryTerrasavrNodeCount(node){return inventoryTerrasavrLeafIds(node).size;}
function inventoryTerrasavrNodeIconId(node){
 const own=Number(node?.icon)||0;if(own&&byId.has(own))return own;
 if(node?.type==="items")return inventoryCategoryIconId(node.id)||75;
 for(const child of node?.nodes||[]){const id=inventoryTerrasavrNodeIconId(child);if(id&&id!==75)return id;}return 75;
}
function inventoryTerrasavrSelectedPath(nodes,targetId,parents=[]){
 for(const node of nodes||[]){if(node.type==="items"&&node.id===targetId)return parents;if(node.type==="group"){const found=inventoryTerrasavrSelectedPath(node.nodes,targetId,parents.concat(node));if(found)return found;}}
 return null;
}

function inventoryCategoryName(id){
 const category=INVENTORY_ITEM_CATEGORIES.find(x=>x.id===id)||INVENTORY_ITEM_CATEGORIES[0];
 return WEB_SETTINGS.lang==="th"?category.th:category.en;
}

function renderInventoryCategoryPicker(){
 if(!inventoryCategoryIndex||!inventoryCategoryCounts)buildInventoryCategoryIndex();
 const counts=inventoryCategoryCounts;
 const selected=INVENTORY_ITEM_CATEGORIES.find(x=>x.id===inventoryItemCategory)||INVENTORY_ITEM_CATEGORIES[0];
 const selectedCount=inventoryItemCategory==="all"?items.length:(counts.get(inventoryItemCategory)||0);
 const label=WEB_SETTINGS.lang==="th"?"\u0e1b\u0e23\u0e30\u0e40\u0e20\u0e17\u0e44\u0e2d\u0e40\u0e17\u0e21":"Item category";
 const totalLabel=WEB_SETTINGS.lang==="th"?"\u0e23\u0e32\u0e22\u0e01\u0e32\u0e23":"items";
 const iconHTML=id=>itemIconHTML(inventoryCategoryIconId(id)||75,"inventory-category-icon").replace('loading="eager"','loading="lazy"');
 const categoryButton=(id,name,iconId)=>{
  const category=INVENTORY_ITEM_CATEGORIES.find(x=>x.id===id)||{id,en:name,th:name};
  const count=counts.get(id)||0;const icon=Number(iconId)||inventoryCategoryIconId(id)||75;
  const categoryLabel=WEB_SETTINGS.lang==="th"?(category.th||category.en||name):(category.en||name);
  return '<button type="button" role="treeitem" class="inventory-category-option'+(id===selected.id?' is-selected':'')+'" data-inventory-category="'+id+'" aria-pressed="'+String(id===selected.id)+'"><span class="inventory-category-option-content">'+itemIconHTML(icon,"inventory-category-icon").replace('loading="eager"','loading="lazy"')+'<span class="inventory-category-option-name">'+esc(categoryLabel)+'</span></span><small>'+count.toLocaleString()+'</small></button>';
 };
 const ancestors=inventoryTerrasavrSelectedPath(inventoryTerrasavrTree,inventoryItemCategory)||[];
 for(const group of ancestors)inventoryCategoryExpanded.add(group.treeId);
 const renderNode=node=>{
  if(node.type==="items")return categoryButton(node.id,node.name,node.icon);
  const expanded=inventoryCategoryExpanded.has(node.treeId);
  const groupCount=inventoryTerrasavrNodeCount(node);
  const groupIcon=itemIconHTML(inventoryTerrasavrNodeIconId(node),"inventory-category-icon").replace('loading="eager"','loading="lazy"');
  const children=(node.nodes||[]).map(renderNode).join("");
  return '<div class="inventory-category-tree-group'+(expanded?' is-expanded':'')+'"><button type="button" class="inventory-category-group" data-inventory-group="'+node.treeId+'" aria-expanded="'+String(expanded)+'"><span class="inventory-category-option-content"><span class="inventory-category-tree-chevron" aria-hidden="true">\u25b8</span>'+groupIcon+'<span class="inventory-category-option-name">'+esc(node.name)+'</span></span><small>'+groupCount.toLocaleString()+'</small></button><div class="inventory-category-children" data-inventory-children="'+node.treeId+'"'+(expanded?'':' hidden')+'>'+children+'</div></div>';
 };
 const groupsHTML=inventoryTerrasavrTree.length?inventoryTerrasavrTree.map(renderNode).join(""):INVENTORY_CATEGORY_GROUPS.map(group=>{const expanded=inventoryCategoryExpanded.has(group.id);const groupCount=group.categories.reduce((sum,id)=>sum+(counts.get(id)||0),0);const groupIcon=itemIconHTML(inventoryGroupIconId(group),"inventory-category-icon").replace('loading="eager"','loading="lazy"');const children=group.categories.map(id=>INVENTORY_ITEM_CATEGORIES.find(category=>category.id===id)).filter(Boolean).map(category=>categoryButton(category.id,category.en,inventoryCategoryIconId(category.id))).join("");return '<div class="inventory-category-tree-group'+(expanded?' is-expanded':'')+'"><button type="button" class="inventory-category-group" data-inventory-group="'+group.id+'" aria-expanded="'+String(expanded)+'"><span class="inventory-category-option-content"><span class="inventory-category-tree-chevron" aria-hidden="true">\u25b8</span>'+groupIcon+'<span class="inventory-category-option-name">'+esc(WEB_SETTINGS.lang==="th"?group.th:group.en)+'</span></span><small>'+groupCount.toLocaleString()+'</small></button><div class="inventory-category-children" data-inventory-children="'+group.id+'"'+(expanded?'':' hidden')+'>'+children+'</div></div>';}).join("");
 return '<div class="inventory-category-picker">'+'<div class="inventory-category-heading"><label class="inventory-category-label">'+label+'</label><span class="inventory-category-total">'+selectedCount.toLocaleString()+' '+totalLabel+'</span></div>'+'<div class="inventory-category-list" id="inventoryCategoryList" role="tree" aria-label="'+label+'">'+'<div class="inventory-category-tree-root">'+categoryButton("all","All items",inventoryCategoryIconId("all")||1)+'</div>'+groupsHTML+'</div>'+'</div>';
}
function renderInventory(searchQuery){
 const preservedQuery=searchQuery??inventorySearchQuery??document.getElementById("itemSearch")?.value??"";
 inventorySearchQuery=preservedQuery;
 ensureSelection("Inventory");
 panel.innerHTML=`
 <div class="inventory-page-layout">
  <section class="section inventory-slots-panel">
   <div class="section-head"><h3>Inventory</h3><span class="mini-meta">50 main · 4 Coin · 4 Ammo</span></div>
   <div class="inventory-slot-structure">
    <div class="inventory-main-grid">${slots("Inventory","Main inventory",0,50)}</div>
    <div class="inventory-side-groups">
     <div class="inventory-aux-group">${slots("Inventory","Coin",50,54)}</div>
     <div class="inventory-aux-group">${slots("Inventory","Ammo",54,58)}</div>
    </div>
    ${inventorySelectedSlotEditor("Inventory")}

   </div>
  </section>
  <section class="section inventory-spawn-panel">
   <div class="section-head"><h3>เสกของ</h3><span class="mini-meta">Search and select an item</span></div>
   <div class="inventory-spawn-layout">
    <div class="item-picker inventory-item-picker">
     <div class="inventory-search-toolbar">
      <input id="itemSearch" type="search" placeholder="Search item name or Item ID…" autocomplete="off">
      <div class="inventory-results-progress" aria-live="polite"></div>
     </div>
     <div id="itemResults" class="item-results"></div>
    </div>
    ${renderInventoryCategoryPicker()}

   </div>
  </section>
 </div>`;
 const searchInput=document.getElementById("itemSearch");if(searchInput)searchInput.value=preservedQuery;
 renderItemResults(preservedQuery);
}
function inventorySelectedSlotFilled(){
 if(selection.group!=="Inventory")return false;
 const slot=arr("Inventory")[selection.index];
 return Number(slot?.ID)>0;
}
function inventorySelectedSlotEditor(g){
 const a=arr(g),hasSelection=selection.group===g&&Number.isInteger(selection.index)&&selection.index>=0&&selection.index<a.length;
 const i=hasSelection?selection.index:-1,x=hasSelection?(a[i]||{ID:0,Stack:0,Prefix:0}):{ID:0,Stack:0,Prefix:0},filled=hasSelection&&Number(x.ID)>0;
 const pendingId=Number(pendingSpawnerItemId)||0;
 if(filled&&inventoryStackDraftSlotIndex!==i){inventoryStackDraftCount=Math.max(1,Math.trunc(Number(x.Stack)||1));inventoryStackDraftSlotIndex=i;}
 const displayId=filled?(Number(x.ID)||0):pendingId;
 const maxStack=maxStackForItem(displayId);
 const displayName=displayId?dbName(displayId):"ยังไม่ได้เลือกไอเทม";
 const targetLabel=hasSelection?"Inventory · Slot "+(i+1):"No slot selected";
 const count=filled?Math.max(1,Math.min(maxStack,Math.trunc(Number(inventoryStackDraftCount)||1))):Math.max(1,Math.min(maxStack,Math.trunc(Number(pendingInventoryCount)||1)));
 const prefixDraft=filled?getSlotPrefixDraft(g,i,x):0;
 const stateText=!hasSelection?(pendingId?"Item selected · click an empty slot to add":"Choose an Inventory slot"):
  filled?(pendingId?"Slot occupied · choose an empty slot":"Editing the item in this slot"):
  pendingId?"Ready to add to this empty slot":"Select an item from Item Spawner";
 const primaryButton=filled
  ?selectedItemChangeButtonHTML(g,i,x,true,count)
  :'<button class="inventory-stack-step inventory-spawn-button" type="button" data-inventory-spawn="1" '+(hasSelection&&pendingId?"":"disabled")+' aria-label="Add selected item to empty slot">＋</button>';
 return '<aside class="inventory-selected-panel">'+
  '<div class="inventory-selected-heading"><h3>'+(filled?"Item in Inventory":"Selected item")+'</h3></div>'+
  '<div class="inventory-stack-panel">'+
   '<div class="inventory-stack-buttons">'+
    primaryButton+
    '<button class="inventory-stack-step inventory-delete-button" type="button" data-inventory-delete="1" '+(filled?"":"disabled")+' aria-label="Delete item from selected slot" title="Delete item"><img class="inventory-delete-icon" src="assets/terraria/UI/Trash_Slot.png" alt="" aria-hidden="true"></button>'+
   '</div>'+
   '<div class="inventory-stack-adjusters">'+
    '<button type="button" class="inventory-stack-adjust-button" data-inventory-stack-action="min" '+(filled?"":"disabled")+' title="Minimum stack">Min</button>'+
    '<button type="button" class="inventory-stack-adjust-button inventory-stack-adjust-step" data-inventory-stack-action="decrease" '+(filled?"":"disabled")+' aria-label="Decrease stack" title="Decrease stack">−</button>'+
    '<input class="inventory-stack-input" type="number" min="1" max="'+maxStack+'" data-inventory-count="'+(filled?"slot":"pending")+'" value="'+count+'" '+(hasSelection&&(filled||pendingId)?"":"disabled")+'>'+
    '<button type="button" class="inventory-stack-adjust-button inventory-stack-adjust-step" data-inventory-stack-action="increase" '+(filled?"":"disabled")+' aria-label="Increase stack" title="Increase stack">+</button>'+
    '<button type="button" class="inventory-stack-adjust-button" data-inventory-stack-action="max" '+(filled?"":"disabled")+' title="Maximum stack">Max</button>'+
   '</div>'+

  '</div>'+
  '<div class="inventory-selected-item">'+
   (displayId?itemIconHTML(displayId,"inventory-selected-icon"):'<div class="inventory-selected-icon-empty">＋</div>')+
   '<div class="inventory-selected-copy"><strong>'+esc(displayName)+'</strong><small>Item ID: '+(displayId||0)+' · '+(hasSelection?"Target: Slot "+(i+1):"Select a slot")+'</small>'+(filled&&pendingId?'<small class="inventory-selected-pending">This slot already contains an item. Choose an empty slot instead.</small>':'')+'</div>'+
  '</div>'+
  '<div class="inventory-selected-extra">'+
   '<div class="control"><label>Prefix ID</label>'+prefixSelectHTML(displayId,prefixDraft,filled)+'</div>'+
  '</div>'+
  '<div class="inventory-favorite-footer selected-actions-footer">'+
  '<button type="button" class="inventory-favorite-toggle'+(x.Favorite?" is-favorite":"")+'" data-inventory-favorite-toggle="1" '+(filled?"":"disabled")+' aria-pressed="'+String(!!x.Favorite)+'" title="'+(x.Favorite?"Unfavorite item":"Favorite item")+'"><img class="inventory-favorite-icon" src="assets/terraria/UI/'+(x.Favorite?"Unfavorite_Item.png":"Favorite_Item.png")+'" alt=""><span>Favorite item</span></button>'+
  prefixStatsButtonHTML(displayId,prefixDraft,filled)+
  '</div>'+
 '</aside>';
}
function refreshInventorySelectionUI(){
 const selectedId=Number(pendingSpawnerItemId)||0;
 panel.querySelectorAll(".inventory-icon-result[data-item-id]").forEach(button=>{
  button.classList.toggle("is-pending",Number(button.dataset.itemId)===selectedId);
 });
 panel.querySelectorAll('.slot-cell[data-slot-group="Inventory"]').forEach(slotButton=>{
  slotButton.classList.toggle("selected",selection.group==="Inventory"&&Number(slotButton.dataset.slotIndex)===selection.index);
 });
 const oldEditor=panel.querySelector(".inventory-selected-panel");
 if(oldEditor)oldEditor.outerHTML=inventorySelectedSlotEditor("Inventory");
 const progress=panel.querySelector(".inventory-search-toolbar .inventory-results-progress");
 if(progress){
  progress.textContent=selectedId
   ?(WEB_SETTINGS.lang==="th"?"เลือกช่อง Inventory ที่ต้องการใส่ไอเทม":"Click an empty Inventory slot to add this item")
   :(WEB_SETTINGS.lang==="th"?"เลือกไอเทมก่อน แล้วเลือกช่อง Inventory":"Choose an item first, then click an empty Inventory slot");
  progress.dataset.loaded=String(inventoryRenderedCount);
  progress.dataset.total=String(inventoryFilteredResults.length);
 }
}
function equipmentSelectedSlotEditor(){
 const groups=["Armor","Dye","MiscEquip","MiscDye"];
 const group=groups.includes(selection.group)?selection.group:"Armor";
 const a=arr(group),index=selection.group===group&&Number.isInteger(selection.index)&&selection.index>=0&&selection.index<a.length?selection.index:-1;
 const slot=index>=0?(a[index]||{ID:0,Stack:0,Prefix:0,Favorite:false}):{ID:0,Stack:0,Prefix:0,Favorite:false};
 const filled=index>=0&&Number(slot.ID)>0;
 const prefixDraft=filled?getSlotPrefixDraft(group,index,slot):0;
 const pendingId=Number(pendingSpawnerItemId)||0;
 const displayId=pendingId||(filled?Number(slot.ID)||0:0);
 const statusText=index<0?(pendingId?"Item selected · click an empty Equipment slot":"Choose an Equipment slot"):
  filled?(pendingId?"Slot occupied · choose an empty slot":"Editing the item in this slot"):
  pendingId?"Ready to equip · click this slot or +":"Select an item from Item Spawner";
 const applyButton=filled?selectedItemChangeButtonHTML(group,index,slot,true,null):'<button class="inventory-stack-step inventory-spawn-button" type="button" data-equipment-spawn="1" '+(index>=0&&!pendingId?"disabled":index>=0&&pendingId?"":"disabled")+' aria-label="Equip selected item">＋</button>';
 const clearButton='<button class="inventory-stack-step inventory-delete-button" type="button" data-equipment-delete="1" '+(filled?"":"disabled")+' aria-label="Clear equipment slot" title="Clear slot"><img class="inventory-delete-icon" src="assets/terraria/UI/Trash_Slot.png" alt="" aria-hidden="true"></button>';
 return '<aside class="inventory-selected-panel equipment-selected-panel">'+
  '<div class="inventory-selected-heading"><h3>'+(filled&&!pendingId?"Item in Equipment":"Selected item")+'</h3></div>'+
  '<div class="inventory-stack-buttons equipment-action-buttons">'+applyButton+clearButton+'</div>'+
  '<div class="inventory-selected-item">'+(displayId?itemIconHTML(displayId,"inventory-selected-icon"):'<div class="inventory-selected-icon-empty">＋</div>')+'<div class="inventory-selected-copy"><strong>'+esc(displayId?dbName(displayId):"No item selected")+'</strong><small>Item ID: '+(displayId||0)+(index>=0?' · Target: Slot '+(index+1):' · Select a slot')+'</small>'+(filled&&pendingId?'<small class="inventory-selected-pending">This slot already contains an item. Choose an empty slot instead.</small>':'')+'</div></div>'+
  '<div class="inventory-selected-extra equipment-selected-extra">'+
   '<div class="control"><label>Prefix ID</label>'+prefixSelectHTML(slot.ID,prefixDraft,filled)+'</div>'+
  '</div>'+
  '<div class="inventory-favorite-footer selected-actions-footer">'+
   '<button type="button" class="inventory-favorite-toggle'+(slot.Favorite?" is-favorite":"")+'" data-equipment-favorite-toggle="1" '+(filled?"":"disabled")+' aria-pressed="'+String(!!slot.Favorite)+'" title="'+(slot.Favorite?"Unfavorite item":"Favorite item")+'"><img class="inventory-favorite-icon" src="assets/terraria/UI/'+(slot.Favorite?"Unfavorite_Item.png":"Favorite_Item.png")+'" alt=""><span>Favorite item</span></button>'+
   prefixStatsButtonHTML(slot.ID,prefixDraft,filled)+
  '</div>'+
 '</aside>';
}
function refreshEquipmentSelectionUI(){
 const selectedId=Number(pendingSpawnerItemId)||0;
 panel.querySelectorAll(".inventory-icon-result[data-item-id]").forEach(button=>button.classList.toggle("is-pending",Number(button.dataset.itemId)===selectedId));
 const oldEditor=panel.querySelector(".equipment-selected-panel");if(oldEditor)oldEditor.outerHTML=equipmentSelectedSlotEditor();
 const progress=panel.querySelector(".inventory-search-toolbar .inventory-results-progress");
 if(progress){progress.textContent=selectedId?(WEB_SETTINGS.lang==="th"?"เลือกช่องอุปกรณ์ที่ว่างเพื่อใส่ไอเทม":"Click an empty Equipment slot to add this item"):(WEB_SETTINGS.lang==="th"?"เลือกไอเทมก่อน แล้วเลือกช่องอุปกรณ์":"Choose an item first, then click an empty Equipment slot");progress.dataset.loaded=String(inventoryRenderedCount);progress.dataset.total=String(inventoryFilteredResults.length);}
}
function refreshSlotSelectionUI(group,index){
 if(selection.index<0)clearSlotPrefixDraft();
 const button=panel.querySelector('.slot-cell[data-slot-group="'+group+'"][data-slot-index="'+index+'"]');
 if(button)button.outerHTML=slotHTML(group,index);
 panel.querySelectorAll(".slot-cell[data-slot-group]").forEach(slotButton=>slotButton.classList.toggle("selected",slotButton.dataset.slotGroup===selection.group&&Number(slotButton.dataset.slotIndex)===selection.index));
 if(activeTab==="inventory")refreshInventorySelectionUI();else if(activeTab==="equipment")refreshEquipmentSelectionUI();else if(activeTab==="banks")refreshStorageSelectionUI();
}
function equipmentSlotCluster(group,label,start,end,position){
 return '<div class="equipment-grid-cluster equipment-grid-'+position+'">'+slots(group,label,start,end)+'</div>';
}
function equipmentLoadoutListHTML(){
 const buttons=[0,1,2].map(index=>{
  const iconState=index===activeLoadoutIndex?"active":"inactive";
  const iconPath="assets/terraria/UI/Loadout_"+(index+1)+"_"+iconState+".png";
  return '<button type="button" class="storage-bank-button equipment-loadout-button'+(index===activeLoadoutIndex?' is-active':'')+'" data-equipment-loadout="'+index+'" aria-pressed="'+String(index===activeLoadoutIndex)+'" '+(!equipmentLoadoutsAvailable?'disabled title="Loadouts are not stored in this file version"':'')+'><img class="equipment-loadout-icon" src="'+iconPath+'" alt="" aria-hidden="true"><span class="storage-bank-button-copy"><strong>Loadout '+(index+1)+'</strong><small>'+(!equipmentLoadoutsAvailable?'Not available':index===activeLoadoutIndex?'Active':'Switch loadout')+'</small></span></button>';
 }).join("");
 return '<aside class="storage-bank-list equipment-loadout-list"><div class="storage-bank-list-heading">Loadouts</div>'+buttons+'</aside>';
}
function renderEquipment(searchQuery){
 const preservedQuery=searchQuery??inventorySearchQuery??document.getElementById("itemSearch")?.value??"";
 inventorySearchQuery=preservedQuery;
 if(!["Armor","Dye","MiscEquip","MiscDye"].includes(selection.group))selection={group:"Armor",index:-1};
 panel.innerHTML=
 '<div class="inventory-page-layout equipment-page-layout">'+
  '<section class="section inventory-slots-panel equipment-slots-panel">'+
   '<div class="section-head"><h3>Equipment</h3><span class="mini-meta">Armor · Vanity · Dyes · Misc equipment</span></div>'+
   '<div class="inventory-slot-structure equipment-slot-structure">'+
    '<div class="equipment-slots-matrix">'+
     '<div class="equipment-grid-row equipment-grid-ten">'+
      equipmentSlotCluster("Armor","Armor",0,3,"left")+
      equipmentSlotCluster("Armor","Accessories",3,10,"right")+
     '</div>'+
     '<div class="equipment-grid-row equipment-grid-ten">'+
      equipmentSlotCluster("Armor","Vanity",10,13,"left")+
      equipmentSlotCluster("Armor","Vanity accessories",13,20,"right")+
     '</div>'+
     '<div class="equipment-grid-row equipment-grid-ten">'+
      equipmentSlotCluster("Dye","Armor dyes",0,3,"left")+
      equipmentSlotCluster("Dye","Accessory dyes",3,10,"right")+
     '</div>'+
     '<div class="equipment-grid-row equipment-grid-five">'+
      equipmentSlotCluster("MiscEquip","Misc equipment",0,5,"wide")+
     '</div>'+
     '<div class="equipment-grid-row equipment-grid-five">'+
      equipmentSlotCluster("MiscDye","Misc dyes",0,5,"wide")+
     '</div>'+
    '</div>'+
    equipmentLoadoutListHTML()+
    equipmentSelectedSlotEditor()+
   '</div>'+
  '</section>'+
  '<section class="section inventory-spawn-panel equipment-spawn-panel">'+
   '<div class="section-head"><h3>Item Spawner</h3><span class="mini-meta">Search and select an item</span></div>'+
   '<div class="inventory-spawn-layout equipment-spawn-layout">'+
    '<div class="item-picker inventory-item-picker">'+
     '<div class="inventory-search-toolbar"><input id="itemSearch" type="search" placeholder="Search item name or Item ID…" autocomplete="off"><div class="inventory-results-progress" aria-live="polite"></div></div>'+
     '<div id="itemResults" class="item-results"></div>'+
    '</div>'+
    renderInventoryCategoryPicker()+
   '</div>'+
  '</section>'+
 '</div>';
 const searchInput=document.getElementById("itemSearch");if(searchInput)searchInput.value=preservedQuery;
 renderItemResults(preservedQuery);
}
function renderBanks(searchQuery){
 const options=["PiggyBank","Safe","DefendersForge","VoidVault"];
 if(!options.includes(activeBank))activeBank=options[0];
 ensureSelection(activeBank);
 const preservedQuery=searchQuery??inventorySearchQuery??document.getElementById("itemSearch")?.value??"";
 inventorySearchQuery=preservedQuery;
 const bankIconIds={PiggyBank:87,Safe:346,DefendersForge:3813,VoidVault:4076};
 const bankButtons=options.map(g=>'<button type="button" class="storage-bank-button'+(g===activeBank?' is-active':'')+'" data-storage-bank="'+g+'" aria-pressed="'+String(g===activeBank)+'">'+itemIconHTML(bankIconIds[g],"storage-bank-icon")+'<span class="storage-bank-button-copy"><strong>'+esc(GROUPS[g][0])+'</strong><small>'+arr(g).length+' slots</small></span></button>').join("");
 panel.innerHTML='<div class="inventory-page-layout">'+
  '<section class="section inventory-slots-panel storage-fixed-row-panel"><div class="section-head"><h3>Storage</h3><span class="mini-meta">'+GROUPS[activeBank][0]+'</span></div><div class="inventory-slot-structure storage-slot-structure"><div class="inventory-main-grid storage-main-grid">'+slots(activeBank,GROUPS[activeBank][0],0,arr(activeBank).length)+'</div><aside class="storage-bank-list"><div class="storage-bank-list-heading">Storage containers</div>'+bankButtons+'</aside>'+itemEditor(activeBank)+'</div></section>'+
  '<section class="section inventory-spawn-panel"><div class="section-head"><h3>Item Spawner</h3><span class="mini-meta">Search and select an item</span></div><div class="inventory-spawn-layout"><div class="item-picker inventory-item-picker"><div class="inventory-search-toolbar"><input id="itemSearch" type="search" placeholder="Search item name or Item ID…" autocomplete="off"><div class="inventory-results-progress" aria-live="polite"></div></div><div id="itemResults" class="item-results"></div></div>'+renderInventoryCategoryPicker()+'</div></section></div>';
 const searchInput=document.getElementById("itemSearch");if(searchInput)searchInput.value=preservedQuery;
 renderItemResults(preservedQuery);
}
function itemEditor(g){
 if(!GROUPS[g]){g="PiggyBank";selection={group:g,index:0};}
 const a=arr(g),hasSelection=selection.group===g&&Number.isInteger(selection.index)&&selection.index>=0&&selection.index<a.length;
 const i=hasSelection?selection.index:-1,x=hasSelection?(a[i]||{ID:0,Stack:0,Prefix:0,Favorite:false}):{ID:0,Stack:0,Prefix:0,Favorite:false},filled=hasSelection&&Number(x.ID)>0;
 const pendingId=Number(pendingSpawnerItemId)||0;
 if(filled&&(storageStackDraftSlotGroup!==g||storageStackDraftSlotIndex!==i)){storageStackDraftSlotGroup=g;storageStackDraftSlotIndex=i;storageStackDraftCount=Math.max(1,Math.trunc(Number(x.Stack)||1));}
 const displayId=filled?(Number(x.ID)||0):pendingId,maxStack=maxStackForItem(displayId),displayName=displayId?dbName(displayId):"No item selected";
 const targetLabel=hasSelection?GROUPS[g][0]+" · Slot "+(i+1):"No slot selected";
 const count=filled?Math.max(1,Math.min(maxStack,Math.trunc(Number(storageStackDraftCount)||1))):Math.max(1,Math.min(maxStack,Math.trunc(Number(storagePendingStackCount)||1)));
 const prefixDraft=filled?getSlotPrefixDraft(g,i,x):0;
 const stateText=!hasSelection?(pendingId?"Item selected · click an empty Storage slot":"Choose a Storage slot"):filled?(pendingId?"Slot occupied · choose an empty slot":"Editing the item in this slot"):pendingId?"Ready to add to this empty slot":"Select an item from Item Spawner";
 const primaryButton=filled?selectedItemChangeButtonHTML(g,i,x,true,count):'<button class="inventory-stack-step inventory-spawn-button" type="button" data-storage-spawn="1" '+(hasSelection&&pendingId?"":"disabled")+' aria-label="Add selected item to empty Storage slot">＋</button>';
 return '<aside class="inventory-selected-panel bank-selected-editor"><div class="storage-selected-content has-favorite">'+
  '<div class="inventory-selected-heading"><h3>Selected item</h3></div>'+
  '<div class="inventory-stack-panel"><div class="inventory-stack-buttons">'+primaryButton+'<button class="inventory-stack-step inventory-delete-button" type="button" data-storage-delete="1" '+(filled?"":"disabled")+' aria-label="Delete item from selected slot" title="Delete item"><img class="inventory-delete-icon" src="assets/terraria/UI/Trash_Slot.png" alt="" aria-hidden="true"></button></div>'+
  '<div class="inventory-stack-adjusters"><button type="button" class="inventory-stack-adjust-button" data-storage-stack-action="min" '+(filled?"":"disabled")+' title="Minimum stack">Min</button><button type="button" class="inventory-stack-adjust-button inventory-stack-adjust-step" data-storage-stack-action="decrease" '+(filled?"":"disabled")+' aria-label="Decrease stack" title="Decrease stack">−</button><input class="inventory-stack-input" type="number" min="1" max="'+maxStack+'" data-storage-count="'+(filled?"slot":"pending")+'" value="'+count+'" '+(hasSelection&&(filled||pendingId)?"":"disabled")+'><button type="button" class="inventory-stack-adjust-button inventory-stack-adjust-step" data-storage-stack-action="increase" '+(filled?"":"disabled")+' aria-label="Increase stack" title="Increase stack">+</button><button type="button" class="inventory-stack-adjust-button" data-storage-stack-action="max" '+(filled?"":"disabled")+' title="Maximum stack">Max</button></div></div>'+
  '<div class="inventory-selected-item">'+(displayId?itemIconHTML(displayId,"inventory-selected-icon"):'<div class="inventory-selected-icon-empty">＋</div>')+'<div class="inventory-selected-copy"><strong>'+esc(displayName)+'</strong><small>Item ID: '+(displayId||0)+' · '+(hasSelection?"Target: Slot "+(i+1):"Select a slot")+'</small>'+(filled&&pendingId?'<small class="inventory-selected-pending">This slot already contains an item. Choose an empty slot instead.</small>':'')+'</div></div>'+
  '<div class="inventory-selected-extra storage-selected-extra"><div class="control"><label>Prefix ID</label>'+prefixSelectHTML(displayId,prefixDraft,filled)+'</div></div>'+
  '<div class="inventory-favorite-footer storage-favorite-footer selected-actions-footer"><button type="button" class="inventory-favorite-toggle'+(x.Favorite?" is-favorite":"")+'" data-storage-favorite-toggle="1" '+(filled?"":"disabled")+' aria-pressed="'+String(!!x.Favorite)+'" title="'+(x.Favorite?"Unfavorite item":"Favorite item")+'"><img class="inventory-favorite-icon" src="assets/terraria/UI/'+(x.Favorite?"Unfavorite_Item.png":"Favorite_Item.png")+'" alt=""><span>Favorite item</span></button>'+prefixStatsButtonHTML(displayId,prefixDraft,filled)+'</div>'+
  '</div></aside>';
}
function refreshStorageSelectionUI(){
 const selectedId=Number(pendingSpawnerItemId)||0;
 panel.querySelectorAll(".inventory-icon-result[data-item-id]").forEach(button=>button.classList.toggle("is-pending",Number(button.dataset.itemId)===selectedId));
 const oldEditor=panel.querySelector(".bank-selected-editor");if(oldEditor)oldEditor.outerHTML=itemEditor(activeBank);
 const progress=panel.querySelector(".inventory-search-toolbar .inventory-results-progress");
 if(progress){progress.textContent=selectedId?"Click an empty Storage slot to add this item":"Choose an item first, then click an empty Storage slot";progress.dataset.loaded=String(inventoryRenderedCount);progress.dataset.total=String(inventoryFilteredResults.length);}
}function updateInventorySpawnerPageIndicator(box){
 if(!box)return;
 const total=inventoryFilteredResults.length;
 const totalPages=Math.max(1,Math.ceil(total/INVENTORY_RESULT_BATCH_SIZE));
 if(!inventorySpawnerRestoring){
  const height=Math.max(1,box.clientHeight||inventorySpawnerViewportHeight||1);
  inventorySpawnerViewportHeight=height;
  inventorySpawnerScrollTop=box.scrollTop;
  inventorySpawnerScrollProgress=box.scrollTop/height;
  inventorySpawnerCurrentPage=Math.max(1,Math.min(totalPages,Math.round(inventorySpawnerScrollProgress)+1));
 }
 inventorySpawnerCurrentPage=Math.max(1,Math.min(totalPages,inventorySpawnerCurrentPage||1));
 const toolbar=box.closest(".inventory-item-picker")?.querySelector(".inventory-search-toolbar");
 let indicator=toolbar?.querySelector(".inventory-page-indicator");
 if(toolbar&&!indicator){indicator=document.createElement("span");indicator.className="inventory-page-indicator";indicator.setAttribute("aria-live","polite");toolbar.appendChild(indicator);}
 if(indicator){
  indicator.textContent=WEB_SETTINGS.lang==="th"?"หน้า "+inventorySpawnerCurrentPage+" / "+totalPages:"Page "+inventorySpawnerCurrentPage+" / "+totalPages;
  indicator.dataset.page=String(inventorySpawnerCurrentPage);
  indicator.dataset.totalPages=String(totalPages);
 }
}
function appendInventoryResultsBatch(box){
 if(!box||!(activeTab==="inventory"||activeTab==="equipment"||activeTab==="banks"))return;
 const start=inventoryRenderedCount;
 const end=Math.min(start+INVENTORY_RESULT_BATCH_SIZE,inventoryFilteredResults.length);
 const batch=inventoryFilteredResults.slice(start,end);
 const slotFilled=inventorySelectedSlotFilled();
 if(batch.length){
  const markup=batch.map(x=>{
   const disabled="";
   return '<button class="item-result inventory-icon-result'+(Number(pendingSpawnerItemId)===Number(x.id)?" is-pending":"")+'" data-item-id="'+Number(x.id)+'" title="'+esc((x.name||("Item "+x.id))+" (#"+x.id+")")+'" aria-label="'+esc((x.name||("Item "+x.id))+", item ID "+x.id)+'">'+itemIconHTML(x.id,"item-result-icon").replace('loading="eager"','loading="lazy"')+'<span class="inventory-item-id-badge">#'+Number(x.id)+'</span></button>';
  }).join("");  const pageNumber=Math.floor(start/INVENTORY_RESULT_BATCH_SIZE)+1;
  const totalPages=Math.max(1,Math.ceil(inventoryFilteredResults.length/INVENTORY_RESULT_BATCH_SIZE));
  const pageLabel=WEB_SETTINGS.lang==="th"?"\u0e2b\u0e19\u0e49\u0e32 "+pageNumber:"Page "+pageNumber;
  const emptySlots=Math.max(0,INVENTORY_RESULT_BATCH_SIZE-batch.length);
  const emptyMarkup=Array.from({length:emptySlots},()=>'<div class="inventory-icon-empty-slot" aria-hidden="true"></div>').join("");
  const pageMarkup='<section class="inventory-results-page" data-page="'+pageNumber+'"><div class="inventory-results-page-title">'+pageLabel+'</div><div class="inventory-results-page-grid">'+markup+emptyMarkup+'</div></section>';
  box.insertAdjacentHTML("beforeend",pageMarkup);
  inventoryRenderedCount=end;
 }
 let progress=box.closest(".inventory-item-picker")?.querySelector(".inventory-search-toolbar .inventory-results-progress");
 if(!progress){
  progress=document.createElement("div");progress.className="inventory-results-progress";
  const toolbar=box.closest(".inventory-item-picker")?.querySelector(".inventory-search-toolbar");
  (toolbar||box).appendChild(progress);
 }
 const total=inventoryFilteredResults.length;
 const pendingId=Number(pendingSpawnerItemId)||0;
 const targetName=activeTab==="equipment"?"Equipment":activeTab==="banks"?"Storage":"Inventory";
 progress.textContent=pendingId
  ?(WEB_SETTINGS.lang==="th"?"เลือกช่อง "+targetName+" ที่ว่างเพื่อใส่ไอเทม":"Click an empty "+targetName+" slot to add this item")
  :(WEB_SETTINGS.lang==="th"?"เลือกไอเทมก่อน แล้วเลือกช่อง "+targetName:"Choose an item first, then click an empty "+targetName+" slot"); progress.dataset.loaded=String(end);
 progress.dataset.total=String(total);
 updateInventorySpawnerPageIndicator(box);
}
function renderItemResults(q){
 const box=document.getElementById("itemResults");if(!box)return;
 const query=String(q??inventorySearchQuery??"").trim().toLowerCase();
 inventorySearchQuery=String(q??inventorySearchQuery??"");
 const usesItemCategories=activeTab==="inventory"||activeTab==="equipment"||activeTab==="banks";
 const filterKey=query+"\u0000"+(usesItemCategories?inventoryItemCategory:"all");
 if(filterKey!==inventorySpawnerFilterKey){inventorySpawnerFilterKey=filterKey;inventorySpawnerScrollTop=0;inventorySpawnerScrollProgress=0;inventorySpawnerCurrentPage=1;}
 const previousHeight=Math.max(1,inventorySpawnerViewportHeight||box.clientHeight||1);
 const restoreProgress=Math.max(0,inventorySpawnerScrollProgress||inventorySpawnerScrollTop/previousHeight);
 const restorePage=Math.max(1,Math.floor(restoreProgress)+1);
 const allResults=items.filter(x=>(!usesItemCategories||inventoryItemCategory==="all"||inventoryCategoryMatches(x,inventoryItemCategory))&&(!query||String(x.name||"").toLowerCase().includes(query)||String(x.key||"").toLowerCase().includes(query)||String(x.id)===query));
 const categoryList=document.getElementById("inventoryCategoryList");
 if(categoryList)requestAnimationFrame(()=>{const current=document.getElementById("inventoryCategoryList");if(current)current.scrollTop=inventoryCategoryScrollTop;});
 if(usesItemCategories){
  inventoryFilteredResults=allResults;
  inventoryRenderedCount=0;
  inventorySpawnerRestoring=true;
  box.onscroll=null;box.onwheel=null;
  box.innerHTML="";
  if(!allResults.length){
   box.innerHTML='<div class="empty-state">'+translateWebText("No items found")+'</div>';
   inventorySpawnerRestoring=false;inventorySpawnerScrollTop=0;inventorySpawnerScrollProgress=0;inventorySpawnerViewportHeight=Math.max(1,box.clientHeight);inventorySpawnerCurrentPage=1;
   updateInventorySpawnerPageIndicator(box);
   return;
  }
  appendInventoryResultsBatch(box);
  box.onscroll=()=>{
   if(!inventorySpawnerRestoring){
    inventorySpawnerScrollTop=box.scrollTop;
    inventorySpawnerViewportHeight=Math.max(1,box.clientHeight);
    inventorySpawnerScrollProgress=inventorySpawnerScrollTop/inventorySpawnerViewportHeight;
    updateInventorySpawnerPageIndicator(box);
   }
   if(inventoryRenderedCount<inventoryFilteredResults.length&&box.scrollTop+box.clientHeight>=box.scrollHeight-Math.max(100,box.clientHeight*.3))appendInventoryResultsBatch(box);
  };
  box.onwheel=event=>{
   if(event.deltaY<=0||inventoryRenderedCount>=inventoryFilteredResults.length)return;
   if(box.scrollHeight<=box.clientHeight+2)appendInventoryResultsBatch(box);
  };
  const requiredPages=Math.min(Math.ceil(allResults.length/INVENTORY_RESULT_BATCH_SIZE),Math.max(restorePage,Math.ceil(restoreProgress)+1));
  const requiredCount=Math.min(allResults.length,requiredPages*INVENTORY_RESULT_BATCH_SIZE);
  while(inventoryRenderedCount<requiredCount)appendInventoryResultsBatch(box);
  box.classList.add("is-restoring-scroll");
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   const height=Math.max(1,box.clientHeight);
   const maxScroll=Math.max(0,box.scrollHeight-box.clientHeight);
   const targetTop=Math.max(0,Math.min(restoreProgress*height,maxScroll));
   box.scrollTop=targetTop;
   inventorySpawnerScrollTop=box.scrollTop;
   inventorySpawnerViewportHeight=height;
   inventorySpawnerScrollProgress=box.scrollTop/height;
   inventorySpawnerRestoring=false;
   updateInventorySpawnerPageIndicator(box);
   requestAnimationFrame(()=>box.classList.remove("is-restoring-scroll"));
  }));
  return;
 }
 box.onscroll=null;box.onwheel=null;
 inventoryFilteredResults=[];inventoryRenderedCount=0;
 const result=allResults.slice(0,50);
 box.innerHTML=result.length?result.map(x=>'<button class="item-result" data-item-id="'+Number(x.id)+'" title="'+esc((x.name||("Item "+x.id))+" (#"+x.id+")")+'">'+itemIconHTML(x.id,"item-result-icon")+'<span class="item-result-name">'+esc(x.name||("Item "+x.id))+'</span><small>#'+x.id+'</small></button>').join(""):'<div class="empty-state">'+translateWebText("No items found")+'</div>';
}
panel.addEventListener("scroll",e=>{
 if(e.target?.id==="itemResults"&&!inventorySpawnerRestoring){inventorySpawnerScrollTop=e.target.scrollTop;inventorySpawnerViewportHeight=Math.max(1,e.target.clientHeight);inventorySpawnerScrollProgress=inventorySpawnerScrollTop/inventorySpawnerViewportHeight;}
 if(e.target?.id==="inventoryCategoryList")inventoryCategoryScrollTop=e.target.scrollTop;
},true);
panel.addEventListener("click",e=>{
 const difficultyTrigger=e.target.closest("#difficultyDropdownTrigger");
 if(difficultyTrigger){
  const wrapper=document.getElementById("difficultyDropdown");
  const open=!wrapper?.classList.contains("is-open");
  if(open){
   closeCharacterGalleryDropdowns("difficultyDropdown");
   if(wrapper){wrapper.classList.add("is-open");difficultyTrigger.setAttribute("aria-expanded","true");positionDifficultyDropdown(wrapper,difficultyTrigger);}
  }else{
   closeCharacterGalleryDropdowns();
  }
  return;
 }
 const difficultyChoice=e.target.closest("[data-difficulty-option]");
 if(difficultyChoice){
  setField("Difficulty",Number(difficultyChoice.dataset.difficultyOption));
  closeCharacterGalleryDropdowns();
  return;
 }
 const loadoutButton=e.target.closest("[data-equipment-loadout]");
 if(loadoutButton&&activeTab==="equipment"){
  switchEquipmentLoadout(Number(loadoutButton.dataset.equipmentLoadout));
  return;
 }
 const bankButton=e.target.closest("[data-storage-bank]");
 if(bankButton&&activeTab==="banks"){
  const nextBank=bankButton.dataset.storageBank;
  if(["PiggyBank","Safe","DefendersForge","VoidVault"].includes(nextBank)&&nextBank!==activeBank){activeBank=nextBank;selection={group:activeBank,index:0};renderBanks(inventorySearchQuery);}
  return;
 }
 const x=e.target;
 const prefixStatsToggle=e.target.closest("[data-prefix-stats-toggle]");
 if(prefixStatsToggle){
  const action=prefixStatsToggle.closest(".prefix-stats-action");
  const open=!action?.classList.contains("is-open");
  panel.querySelectorAll(".prefix-stats-action.is-open").forEach(other=>{
   other.classList.remove("is-open");
   const button=other.querySelector("[data-prefix-stats-toggle]");
   const popover=other.querySelector(".prefix-stats-popover");
   if(button)button.setAttribute("aria-expanded","false");
   if(popover)popover.hidden=true;
  });
  if(open&&action){
   action.classList.add("is-open");
   const popover=action.querySelector(".prefix-stats-popover");
   if(popover)popover.hidden=false;
   prefixStatsToggle.setAttribute("aria-expanded","true");
  }
  return;
 }
 const clickedSlot=e.target.closest("[data-slot-group]");
 if(clickedSlot){
  const group=clickedSlot.dataset.slotGroup,index=Number(clickedSlot.dataset.slotIndex),slot=arr(group)[index];
  if(activeTab==="inventory"&&group==="Inventory"){
   const pendingId=Number(pendingSpawnerItemId)||0;
   if(pendingId>0&&slot&&Number(slot.ID)<=0){const limit=maxStackForItem(pendingId),count=Math.max(1,Math.min(limit,Math.trunc(Number(pendingInventoryCount)||1)));arr(group)[index]={ID:pendingId,Stack:count,Prefix:0,Favorite:false};pendingSpawnerItemId=0;pendingInventoryCount=1;inventoryCountDraftSlotIndex=-1;inventoryStackDraftSlotIndex=index;inventoryStackDraftCount=count;selection={group,index};changed();refreshSlotSelectionUI(group,index);drawPreview();return;}
   if(pendingId>0&&slot&&Number(slot.ID)>0){pendingSpawnerItemId=0;pendingInventoryCount=1;inventoryCountDraftSlotIndex=-1;selection={group,index};inventoryStackDraftSlotIndex=index;inventoryStackDraftCount=Math.max(1,Math.trunc(Number(slot.Stack)||1));refreshSlotSelectionUI(group,index);return;}
   if(selection.group===group&&selection.index===index){selection={group,index:-1};pendingSpawnerItemId=0;pendingInventoryCount=1;inventoryCountDraftSlotIndex=-1;inventoryStackDraftSlotIndex=-1;inventoryStackDraftCount=1;}else{selection={group,index};pendingSpawnerItemId=0;pendingInventoryCount=1;inventoryCountDraftSlotIndex=-1;if(Number(slot?.ID)>0){inventoryStackDraftSlotIndex=index;inventoryStackDraftCount=Math.max(1,Math.trunc(Number(slot.Stack)||1));}else{inventoryStackDraftSlotIndex=-1;inventoryStackDraftCount=1;}}
   refreshSlotSelectionUI(group,index);return;
  }
  if(activeTab==="banks"&&group===activeBank){
   const pendingId=Number(pendingSpawnerItemId)||0;
   if(pendingId>0&&slot&&Number(slot.ID)<=0){const limit=maxStackForItem(pendingId),count=Math.max(1,Math.min(limit,Math.trunc(Number(storagePendingStackCount)||1)));arr(group)[index]={ID:pendingId,Stack:count,Prefix:0,Favorite:false};pendingSpawnerItemId=0;storagePendingStackCount=1;storageStackDraftSlotGroup=group;storageStackDraftSlotIndex=index;storageStackDraftCount=count;selection={group,index};changed();renderBanks(inventorySearchQuery);return;}
   selection={group,index};if(Number(slot?.ID)>0){storageStackDraftSlotGroup=group;storageStackDraftSlotIndex=index;storageStackDraftCount=Math.max(1,Math.trunc(Number(slot.Stack)||1));}renderBanks(inventorySearchQuery);return;
  }
  if(activeTab==="equipment"&&["Armor","Dye","MiscEquip","MiscDye"].includes(group)){
   const pendingId=Number(pendingSpawnerItemId)||0;
   if(pendingId>0&&slot&&Number(slot.ID)<=0){arr(group)[index]={ID:pendingId,Stack:1,Prefix:0,Favorite:false};pendingSpawnerItemId=0;selection={group,index};changed();refreshSlotSelectionUI(group,index);drawPreview();return;}
   if(pendingId>0&&slot&&Number(slot.ID)>0){selection={group,index};refreshSlotSelectionUI(group,index);return;}
   if(selection.group===group&&selection.index===index)selection={group,index:-1};else selection={group,index};
   refreshSlotSelectionUI(group,index);return;
  }
 }
 const equipmentSpawn=e.target.closest("[data-equipment-spawn]");
 if(equipmentSpawn){const group=selection.group,index=selection.index,id=Number(pendingSpawnerItemId)||0,slot=arr(group)[index];if(id<=0||!Number.isInteger(index)||index<0||!slot||Number(slot.ID)>0)return;arr(group)[index]={ID:id,Stack:1,Prefix:0,Favorite:false};pendingSpawnerItemId=0;changed();refreshSlotSelectionUI(group,index);drawPreview();return;}
 const bankClear=e.target.closest("[data-action=\"clear\"]");
 if(bankClear&&activeTab==="banks"){const group=activeBank,index=selection.group===group?selection.index:-1,slot=arr(group)[index];if(index<0||!slot||Number(slot.ID)<=0)return;arr(group)[index]={ID:0,Stack:0,Prefix:0,Favorite:false};changed();renderBanks(inventorySearchQuery);return;}
 const equipmentFavoriteToggle=e.target.closest("[data-equipment-favorite-toggle]");
 if(equipmentFavoriteToggle){
  const group=selection.group,index=selection.index,slot=arr(group)[index];
  if(!["Armor","Dye","MiscEquip","MiscDye"].includes(group)||index<0||!slot||Number(slot.ID)<=0)return;
  slot.Favorite=!slot.Favorite;changed();refreshSlotSelectionUI(group,index);return;
 }
 const equipmentDelete=e.target.closest("[data-equipment-delete]");
 if(equipmentDelete){const group=selection.group,index=selection.index,slot=arr(group)[index];if(!["Armor","Dye","MiscEquip","MiscDye"].includes(group)||!Number.isInteger(index)||index<0||!slot||Number(slot.ID)<=0)return;arr(group)[index]={ID:0,Stack:0,Prefix:0,Favorite:false};pendingSpawnerItemId=0;changed();refreshSlotSelectionUI(group,index);drawPreview();return;}

 const profileTab=e.target.closest("[data-profile-tab]");
 if(profileTab){
  activeProfileTab=profileTab.dataset.profileTab;
  panel.querySelectorAll("[data-profile-tab]").forEach(button=>{
   const selected=button===profileTab;
   button.classList.toggle("active",selected);
   button.setAttribute("aria-pressed",String(selected));
  });
  panel.querySelectorAll("[data-profile-panel]").forEach(content=>{
   content.classList.toggle("hidden",content.dataset.profilePanel!==activeProfileTab);
  });
  return;
 }

 const statStep=e.target.closest("[data-stat-step]");
 if(statStep){
  const key=statStep.dataset.statStep, direction=Number(statStep.dataset.direction)||0;
  const maxHealth=Math.max(0,Number(player.HealthMax)||0);
  const currentValues={HealthBaseMax:Math.min(400,maxHealth),HealthGoldMax:Math.max(0,Math.min(100,maxHealth-400)),ManaMax:Math.max(0,Math.min(200,Number(player.ManaMax)||0))};
  const stepSizes={HealthBaseMax:20,HealthGoldMax:5,ManaMax:20};
  if(Object.prototype.hasOwnProperty.call(currentValues,key))setHealthManaField(key,currentValues[key]+direction*stepSizes[key],true);
  return;
 }
 if(e.target.closest("#profileZoomSmaller")){setZoom(Math.max(0.5,Math.round((zoom-0.1)*10)/10),true);return;}
 if(e.target.closest("#profileZoomLarger")){setZoom(Math.min(1.5,Math.round((zoom+0.1)*10)/10),true);return;}
 if(e.target.closest("#profileZoomReset")){previewZoomManual=false;setZoom(1);return;}

 const voiceChoice=e.target.closest("[data-voice-variant]");
 if(voiceChoice){setField("VoiceVariant",Number(voiceChoice.dataset.voiceVariant));playVoicePreview();return;}
 const hairDyeTrigger=e.target.closest("#hairDyeDropdownTrigger");
 if(hairDyeTrigger){
  const wrapper=document.getElementById("hairDyeDropdown");
  const open=!wrapper?.classList.contains("is-open");
  closeCharacterGalleryDropdowns();
  if(wrapper){wrapper.classList.toggle("is-open",open);hairDyeTrigger.setAttribute("aria-expanded",String(open));if(open){positionCharacterGalleryDropdown(wrapper,hairDyeTrigger);renderOpenAppearanceGalleryFrame(performance.now(),false).catch(err=>console.error("Hair dye gallery render failed",err));syncHairDyeGalleryAnimation();}}
  return;
 }
 const hairDyeChoice=e.target.closest("[data-hair-dye]");
 if(hairDyeChoice){closeCharacterGalleryDropdowns();setField("HairDye",Number(hairDyeChoice.dataset.hairDye));return;}const hairStyleTrigger=e.target.closest("#hairStyleDropdownTrigger");
 if(hairStyleTrigger){
  const wrapper=document.getElementById("hairStyleDropdown");
  const open=!wrapper?.classList.contains("is-open");
  closeCharacterGalleryDropdowns();
  if(wrapper){wrapper.classList.toggle("is-open",open);hairStyleTrigger.setAttribute("aria-expanded",String(open));if(open){positionCharacterGalleryDropdown(wrapper,hairStyleTrigger);renderOpenAppearanceGalleryFrame(performance.now(),false).catch(err=>console.error("Hair style gallery render failed",err));syncHairDyeAnimation();}}
  return;
 }
 const hairChoice=e.target.closest("[data-hair-style]");
 if(hairChoice){closeCharacterGalleryDropdowns();setField("HairStyle",Number(hairChoice.dataset.hairStyle));return;}
 const skinVariantTrigger=e.target.closest("#skinVariantDropdownTrigger");
 if(skinVariantTrigger){
  const wrapper=document.getElementById("skinVariantDropdown");
  const open=!wrapper?.classList.contains("is-open");
  closeCharacterGalleryDropdowns();
  if(wrapper){wrapper.classList.toggle("is-open",open);skinVariantTrigger.setAttribute("aria-expanded",String(open));if(open){positionCharacterGalleryDropdown(wrapper,skinVariantTrigger);renderOpenAppearanceGalleryFrame(performance.now(),false).catch(err=>console.error("Skin variant gallery render failed",err));syncHairDyeAnimation();}}
  return;
 }
 const skinVariantChoice=e.target.closest("[data-skin-variant]");
 if(skinVariantChoice){closeCharacterGalleryDropdowns();setField("SkinVariant",Number(skinVariantChoice.dataset.skinVariant));return;} const equipmentToggle=e.target.closest("#equipmentPreviewToggle");
 if(equipmentToggle){showEquipmentInPreview=!showEquipmentInPreview;localStorage.setItem("terraEdit.showEquipment",String(showEquipmentInPreview));updateEquipmentPreviewToggle();drawPreview();return;}
 const selectedItemChange=e.target.closest("[data-selected-item-change]");
 if(selectedItemChange){applySelectedItemChanges();return;}
 const storageStackAction=e.target.closest("[data-storage-stack-action]");
 if(storageStackAction){const index=selection.group===activeBank?selection.index:-1,slot=arr(activeBank)[index];if(index<0||!slot||Number(slot.ID)<=0)return;const limit=maxStackForItem(slot.ID),current=Math.max(1,Math.min(limit,Math.trunc(Number(storageStackDraftCount)||Number(slot.Stack)||1))),action=storageStackAction.dataset.storageStackAction,value=action==="min"?1:action==="max"?limit:action==="increase"?Math.min(limit,current+1):Math.max(1,current-1);storageStackDraftSlotGroup=activeBank;storageStackDraftSlotIndex=index;storageStackDraftCount=value;const countInput=panel.querySelector('[data-storage-count="slot"]');if(countInput)countInput.value=String(value);updateSelectedItemChangeButton();return;}
 const storageSetStack=e.target.closest("[data-storage-set-stack]");
 if(storageSetStack){const index=selection.group===activeBank?selection.index:-1,slot=arr(activeBank)[index];if(index<0||!slot||Number(slot.ID)<=0)return;const limit=maxStackForItem(slot.ID),count=Math.max(1,Math.min(limit,Math.trunc(Number(storageStackDraftCount)||1)));slot.Stack=count;storageStackDraftSlotGroup=activeBank;storageStackDraftSlotIndex=index;storageStackDraftCount=count;changed();renderBanks(inventorySearchQuery);return;}
 const storageSpawn=e.target.closest("[data-storage-spawn]");
 if(storageSpawn){const id=Number(pendingSpawnerItemId)||0,index=selection.group===activeBank?selection.index:-1,slot=arr(activeBank)[index];if(id<=0||index<0||!slot||Number(slot.ID)>0)return;const limit=maxStackForItem(id),count=Math.max(1,Math.min(limit,Math.trunc(Number(storagePendingStackCount)||1)));arr(activeBank)[index]={ID:id,Stack:count,Prefix:0,Favorite:false};pendingSpawnerItemId=0;storagePendingStackCount=1;storageStackDraftSlotGroup=activeBank;storageStackDraftSlotIndex=index;storageStackDraftCount=count;changed();renderBanks(inventorySearchQuery);return;}
 const storageDelete=e.target.closest("[data-storage-delete]");
 if(storageDelete){const index=selection.group===activeBank?selection.index:-1,slot=arr(activeBank)[index];if(index<0||!slot||Number(slot.ID)<=0)return;arr(activeBank)[index]={ID:0,Stack:0,Prefix:0,Favorite:false};pendingSpawnerItemId=0;storagePendingStackCount=1;storageStackDraftSlotGroup=activeBank;storageStackDraftSlotIndex=index;storageStackDraftCount=1;changed();renderBanks(inventorySearchQuery);return;}
 const storageFavoriteToggle=e.target.closest("[data-storage-favorite-toggle]");
 if(storageFavoriteToggle){const index=selection.group===activeBank?selection.index:-1,slot=arr(activeBank)[index];if(index<0||!slot||Number(slot.ID)<=0)return;slot.Favorite=!slot.Favorite;changed();renderBanks(inventorySearchQuery);return;}
 const stackAction=e.target.closest("[data-inventory-stack-action]");
 if(stackAction){
  const index=selection.group==="Inventory"?selection.index:-1,slot=arr("Inventory")[index];
  if(index<0||!slot||Number(slot.ID)<=0)return;
  const limit=maxStackForItem(slot.ID);
  const current=Math.max(1,Math.min(limit,Math.trunc(Number(inventoryStackDraftCount)||Number(slot.Stack)||1)));
  const action=stackAction.dataset.inventoryStackAction;
  const value=action==="min"?1:action==="max"?limit:action==="increase"?Math.min(limit,current+1):Math.max(1,current-1);
  inventoryStackDraftSlotIndex=index;inventoryStackDraftCount=value;
  const countInput=panel.querySelector('[data-inventory-count="slot"]');
  if(countInput)countInput.value=String(value);
  updateSelectedItemChangeButton();
  return;
 }
 const inventoryFavoriteToggle=e.target.closest("[data-inventory-favorite-toggle]");
 if(inventoryFavoriteToggle){
  const index=selection.group==="Inventory"?selection.index:-1,slot=arr("Inventory")[index];
  if(index<0||!slot||Number(slot.ID)<=0)return;
  slot.Favorite=!slot.Favorite;
  changed();render();return;
 }
 const inventorySpawn=e.target.closest("[data-inventory-spawn]");
 if(inventorySpawn){
  const id=Number(pendingSpawnerItemId)||0,a=arr("Inventory"),index=selection.group==="Inventory"?selection.index:-1;
  if(id<=0||index<0)return;
  const old=a[index]||{ID:0,Stack:0,Prefix:0,Favorite:false};
  if(Number(old.ID)>0)return;
  const limit=maxStackForItem(id);
  const count=Math.max(1,Math.min(limit,Math.trunc(Number(pendingInventoryCount)||1)));
  a[index]={ID:id,Stack:count,Prefix:0,Favorite:false};
  pendingSpawnerItemId=0;pendingInventoryCount=count;inventoryCountDraftSlotIndex=index;
  inventoryStackDraftSlotIndex=index;inventoryStackDraftCount=count;
  selection={group:"Inventory",index};changed();render();drawPreview();return;
 } const inventorySetStack=e.target.closest("[data-inventory-set-stack]");
 if(inventorySetStack){
  const index=selection.group==="Inventory"?selection.index:-1,slot=arr("Inventory")[index];
  if(index<0||!slot||Number(slot.ID)<=0)return;
  const currentId=Number(slot.ID)||0,candidateId=Number(pendingSpawnerItemId)||0;

  const limit=maxStackForItem(currentId);
  const count=Math.max(1,Math.min(limit,Math.trunc(Number(inventoryStackDraftCount)||1)));
  slot.Stack=count;
  inventoryStackDraftCount=count;inventoryStackDraftSlotIndex=index;
  changed();render();drawPreview();return;
 } const inventoryDelete=e.target.closest("[data-inventory-delete]");
 if(inventoryDelete){
  const a=arr("Inventory"),index=selection.group==="Inventory"?selection.index:-1,slot=a[index];
  if(index<0||!slot||Number(slot.ID)<=0)return;
  a[index]={ID:0,Stack:0,Prefix:0,Favorite:false};
  pendingSpawnerItemId=0;pendingInventoryCount=1;inventoryCountDraftSlotIndex=-1;inventoryStackDraftSlotIndex=-1;inventoryStackDraftCount=1;
  selection={group:"Inventory",index};changed();render();drawPreview();return;
 } const stackAdjust=e.target.closest("[data-stack-adjust]");
 if(stackAdjust){
  const a=arr(selection.group),index=selection.index,slot=a[index];
  if(!Number.isInteger(index)||index<0||!slot||Number(slot.ID)<=0)return;
  const limit=maxStackForItem(slot.ID);
  slot.Stack=Math.max(1,Math.min(limit,(Number(slot.Stack)||1)+Number(stackAdjust.dataset.stackAdjust||0)));
  changed();render();return;
 }
 const categoryGroup=e.target.closest("[data-inventory-group]");
 if(categoryGroup){
  const groupId=categoryGroup.dataset.inventoryGroup;
  const children=panel.querySelector('[data-inventory-children="'+groupId+'"]');
  const expanded=categoryGroup.getAttribute("aria-expanded")==="true";
  if(children){
   children.hidden=expanded;
   categoryGroup.setAttribute("aria-expanded",String(!expanded));
   categoryGroup.closest(".inventory-category-tree-group")?.classList.toggle("is-expanded",!expanded);
   if(expanded)inventoryCategoryExpanded.delete(groupId);else inventoryCategoryExpanded.add(groupId);
  }
  return;
 } const categoryOption=e.target.closest("[data-inventory-category]");
 if(categoryOption){
  inventoryItemCategory=categoryOption.dataset.inventoryCategory||"all";
  const query=document.getElementById("itemSearch")?.value||"";
  const categoryList=document.getElementById("inventoryCategoryList");
  const categoryScrollTop=categoryList?.scrollTop||0;
  if(activeTab==="equipment")renderEquipment(query);else if(activeTab==="banks")renderBanks(query);else renderInventory(query);
  const nextCategoryList=document.getElementById("inventoryCategoryList");
  if(nextCategoryList){
   nextCategoryList.scrollTop=categoryScrollTop;
   requestAnimationFrame(()=>{
    const restoredCategoryList=document.getElementById("inventoryCategoryList");
    if(restoredCategoryList)restoredCategoryList.scrollTop=categoryScrollTop;
   });
  }
  return;
 } const inventorySearchResult=e.target.closest(".item-result[data-item-id]");
 if(inventorySearchResult&&activeTab==="inventory"){

  const clickedItemId=Number(inventorySearchResult.dataset.itemId)||0;
  if(Number(pendingSpawnerItemId)===clickedItemId){
   pendingSpawnerItemId=0;
   pendingInventoryCount=1;
  }else{
   pendingSpawnerItemId=clickedItemId;
   pendingInventoryCount=1;
  }
  selection={group:"Inventory",index:-1};
  inventoryCountDraftSlotIndex=-1;
  inventoryStackDraftSlotIndex=-1;
  inventoryStackDraftCount=1;
  refreshInventorySelectionUI();
  return;
 } if(inventorySearchResult&&activeTab==="banks"){
  const clickedItemId=Number(inventorySearchResult.dataset.itemId)||0;
  pendingSpawnerItemId=Number(pendingSpawnerItemId)===clickedItemId?0:clickedItemId;
  storagePendingStackCount=1;refreshStorageSelectionUI();return;
 } if(inventorySearchResult&&activeTab==="equipment"){
  const clickedItemId=Number(inventorySearchResult.dataset.itemId)||0;
  pendingSpawnerItemId=Number(pendingSpawnerItemId)===clickedItemId?0:clickedItemId;
  if(!["Armor","Dye","MiscEquip","MiscDye"].includes(selection.group))selection={group:"Armor",index:-1};
  refreshEquipmentSelectionUI();
  return;
 } if(x.hasAttribute("data-playtime-part")){const parts={hours:Number(document.getElementById("playtimeHours")?.value||0),minutes:Number(document.getElementById("playtimeMinutes")?.value||0),seconds:Number(document.getElementById("playtimeSeconds")?.value||0)};const valid=Number.isInteger(parts.hours)&&parts.hours>=0&&parts.hours<=99999999&&Number.isInteger(parts.minutes)&&parts.minutes>=0&&parts.minutes<=59&&Number.isInteger(parts.seconds)&&parts.seconds>=0&&parts.seconds<=59;for(const input of panel.querySelectorAll("[data-playtime-part]"))input.setCustomValidity(valid?"":"Enter valid hours, minutes (0-59), and seconds (0-59)");if(valid){const total=parts.hours*3600+parts.minutes*60+parts.seconds;if(Number.isSafeInteger(total)&&total<=900719925)setField("PlayTime",total*10000000);}return;}
 if(x.dataset.field){const k=x.dataset.field;if(["HealthBaseMax","HealthGoldMax","ManaMax","NumberOfDeathsPVE"].includes(k)||x.type==="checkbox")return;if(k==="Name")setField(k,x.value);else if(k==="VoicePitchOffset"){const value=Math.round(Math.max(Number(x.min),Math.min(Number(x.max),Number(x.value)||0))*10)/10;setField(k,value);}else setField(k,Math.max(Number(x.min||0),Math.min(Number(x.max||999999),Number(x.value)||0)));}
 if(x.dataset.color){const c=x.value.slice(1);setField(x.dataset.color,{R:parseInt(c.slice(0,2),16),G:parseInt(c.slice(2,4),16),B:parseInt(c.slice(4,6),16)});}
 if(x.dataset.slotProp){const a=arr(selection.group),slot=a[selection.index];if(!slot)return;const key=x.dataset.slotProp;if(key==="Favorite")slot.Favorite=x.checked;else if(key==="Stack"){const id=Number(slot.ID)||0,limit=id?maxStackForItem(id):0;slot.Stack=id?Math.max(1,Math.min(limit,Math.trunc(Number(x.value)||1))):0;x.value=String(slot.Stack);}else slot[key]=Number(x.value)||0;changed();}
 if(x.dataset.buffId!==undefined){player.Buffs[Number(x.dataset.buffId)].ID=Math.max(0,Number(x.value)||0);changed();}
 if(x.dataset.buffTime!==undefined){player.Buffs[Number(x.dataset.buffTime)].Time=Math.max(0,Number(x.value)||0);changed();}
});
document.addEventListener("click",e=>{
 const target=e.target instanceof Element?e.target:e.target?.parentElement;
 const openCharacterGallery=document.querySelector("#skinVariantDropdown.is-open,#hairStyleDropdown.is-open,#hairDyeDropdown.is-open,#difficultyDropdown.is-open");
 if(openCharacterGallery&&!target?.closest("#skinVariantDropdown,#hairStyleDropdown,#hairDyeDropdown,#difficultyDropdown"))closeCharacterGalleryDropdowns();
 if(!target?.closest(".prefix-stats-action")){document.querySelectorAll(".prefix-stats-action.is-open").forEach(action=>{action.classList.remove("is-open");const button=action.querySelector("[data-prefix-stats-toggle]");const popover=action.querySelector(".prefix-stats-popover");if(button)button.setAttribute("aria-expanded","false");if(popover)popover.hidden=true;});}
 if(target?.closest(".navbtn"))return;
 const clickedSlot=target?.closest("[data-slot-group]");
 const clickedSpawnerItem=target?.closest(".item-result[data-item-id]");
 if(target?.closest(".selected-actions-footer, .prefix-stats-action, [data-selected-item-change]"))return;
 if(!clickedSlot&&!clickedSpawnerItem&&!target?.closest(".bank-selected-editor, .inventory-selected-panel, [data-storage-bank]")){
  if(activeTab==="inventory"&&Number(pendingSpawnerItemId)>0){pendingSpawnerItemId=0;pendingInventoryCount=1;refreshInventorySelectionUI();}
  if(activeTab==="equipment"&&Number(pendingSpawnerItemId)>0){pendingSpawnerItemId=0;refreshEquipmentSelectionUI();}
  if(activeTab==="banks"&&Number(pendingSpawnerItemId)>0){pendingSpawnerItemId=0;panel.querySelectorAll(".item-result[data-item-id]").forEach(button=>button.classList.remove("is-pending"));const progress=panel.querySelector(".inventory-results-progress");if(progress)progress.textContent="Choose an item, then click an empty Storage slot";}
 }
 const isEquipment=activeTab==="equipment"&&["Armor","Dye","MiscEquip","MiscDye"].includes(selection.group);
 const isInventory=activeTab==="inventory"&&selection.group==="Inventory";
 const isStorage=activeTab==="banks"&&selection.group===activeBank;
 if((!isEquipment&&!isInventory&&!isStorage)||selection.index<0)return;
 if(target?.closest("[data-slot-group], [data-storage-bank], .inventory-spawn-panel, .bank-selected-editor"))return;
 if(target?.closest("[data-equipment-spawn], [data-equipment-delete], [data-inventory-spawn], [data-inventory-delete], [data-inventory-set-stack], [data-inventory-stack-action], [data-inventory-favorite-toggle], [data-inventory-count], [data-storage-spawn], [data-storage-delete], [data-storage-set-stack], [data-storage-stack-action], [data-storage-favorite-toggle], [data-storage-count], [data-slot-prop], .bank-selected-editor"))return;
 const group=selection.group,index=selection.index;
 selection={group,index:-1};
 if(isInventory){inventoryCountDraftSlotIndex=-1;inventoryStackDraftSlotIndex=-1;inventoryStackDraftCount=1;}
 refreshSlotSelectionUI(group,index);
});
panel.addEventListener("input",e=>{
 const x=e.target;
 if(x.id==="itemSearch"){inventorySearchQuery=x.value;renderItemResults(x.value);return;}
 if(x.hasAttribute("data-storage-count")){const isSlot=x.dataset.storageCount==="slot",slot=isSlot?arr(activeBank)[selection.index]:null,itemId=isSlot?(Number(slot?.ID)||0):(Number(pendingSpawnerItemId)||0),max=maxStackForItem(itemId);if(x.value!==""){const value=Math.max(1,Math.min(max,Math.trunc(Number(x.value)||1)));if(isSlot){storageStackDraftSlotGroup=activeBank;storageStackDraftSlotIndex=selection.index;storageStackDraftCount=value;}else storagePendingStackCount=value;x.value=String(value);}updateSelectedItemChangeButton();return;}
 if(x.hasAttribute("data-inventory-count")){const isSlot=x.dataset.inventoryCount==="slot",slot=isSlot?arr("Inventory")[selection.index]:null,itemId=isSlot?(Number(slot?.ID)||0):(Number(pendingSpawnerItemId)||0),max=maxStackForItem(itemId);if(x.value!==""){const value=Math.max(1,Math.min(max,Math.trunc(Number(x.value)||1)));if(isSlot)inventoryStackDraftCount=value;else pendingInventoryCount=value;x.value=String(value);}updateSelectedItemChangeButton();return;}
 if(x.dataset.slotProp){const slot=arr(selection.group)[selection.index];if(!slot||x.dataset.slotProp!=="Prefix")return;const nextPrefix=Math.trunc(Number(x.value));if(!Number.isInteger(nextPrefix)||!setSlotPrefixDraft(selection.group,selection.index,slot,nextPrefix))return;x.style.color=prefixTextColor(slot.ID,nextPrefix);return;}
});
panel.addEventListener("change",e=>{const x=e.target;if(x.hasAttribute("data-storage-count")){const isSlot=x.dataset.storageCount==="slot",slot=isSlot?arr(activeBank)[selection.index]:null,itemId=isSlot?(Number(slot?.ID)||0):(Number(pendingSpawnerItemId)||0),max=maxStackForItem(itemId),value=Math.max(1,Math.min(max,Math.trunc(Number(x.value)||1)));if(isSlot){storageStackDraftSlotGroup=activeBank;storageStackDraftSlotIndex=selection.index;storageStackDraftCount=value;}else storagePendingStackCount=value;x.value=String(value);return;}if(x.hasAttribute("data-inventory-count")){const isSlot=x.dataset.inventoryCount==="slot",slot=isSlot?arr("Inventory")[selection.index]:null,itemId=isSlot?(Number(slot?.ID)||0):(Number(pendingSpawnerItemId)||0),max=maxStackForItem(itemId),value=Math.max(1,Math.min(max,Math.trunc(Number(x.value)||1)));if(isSlot)inventoryStackDraftCount=value;else pendingInventoryCount=value;x.value=String(value);return;} if(x.dataset.field&&x.type==="checkbox"){setField(x.dataset.field,x.checked);}else if(x.dataset.field==="NumberOfDeathsPVE"){setField("NumberOfDeathsPVE",Math.max(0,Math.min(2147483647,Math.trunc(Number(x.value)||0))));}else if(x.dataset.field&&["HealthBaseMax","HealthGoldMax","ManaMax"].includes(x.dataset.field)){setHealthManaField(x.dataset.field,Number(x.value),true);}else if(x.dataset.slotProp==="Prefix"){const slot=arr(selection.group)[selection.index];if(slot){const nextPrefix=Math.trunc(Number(x.value));if(Number.isInteger(nextPrefix)&&setSlotPrefixDraft(selection.group,selection.index,slot,nextPrefix)){x.style.color=prefixTextColor(slot.ID,nextPrefix);updateSelectedItemChangeButton();}}}else if(x.id==="voiceVariantSelect"){setField("VoiceVariant",Number(x.value));playVoicePreview();}else if(x.id==="voicePitchRange"){playVoicePreview();}});
function renderBuffs(){
 const a=player.Buffs||[];
 panel.innerHTML='<div class="section"><div class="section-head"><h3>Buff & debuff slots</h3><span class="mini-meta">'+a.length+' slots · 60 ticks = 1 second</span></div><div class="buff-list">'+a.map((x,i)=>'<div class="buff-row"><span>#'+(i+1)+'</span><input type="number" min="0" max="100000" data-buff-id="'+i+'" value="'+(x.ID||0)+'" title="Buff ID"><input type="number" min="0" max="2147483647" data-buff-time="'+i+'" value="'+(x.Time||0)+'" title="Duration ticks"></div>').join("")+'</div><div class="subtext">แก้ไข Buff ID และระยะเวลาได้โดยตรง ใช้ ID ที่ถูกต้องของเกมเท่านั้น</div></div>';
}
function renderSpawn(){
 const a=player.SpawnPoints||[];
 panel.innerHTML='<div class="section"><div class="section-head"><h3>Saved spawn points</h3><span class="mini-meta">'+a.length+' points</span></div>'+
 (a.length?'<div class="spawn-list">'+a.map((x,i)=>'<div class="spawn-row"><span>#'+(i+1)+'</span><div class="control"><label>World</label><input class="readonly" readonly value="'+esc(x.WorldName)+'"></div><div class="control"><label>X</label><input class="readonly" readonly value="'+x.X+'"></div><div class="control"><label>Y</label><input class="readonly" readonly value="'+x.Y+'"></div></div>').join("")+'</div>':'<div class="empty-state">ไม่มีจุดเกิดที่บันทึกไว้</div>')+
 '<div class="subtext">แสดงจุดเกิดที่อ่านจากไฟล์ได้ รุ่นนี้ยังไม่เปิดแก้ตำแหน่งหรือเพิ่ม/ลบ เพื่อป้องกันการเปลี่ยนโครงสร้างข้อมูลแบบแปรผัน</div></div>';
}

async function loadTexture(path){
 if(textureCache.has(path))return textureCache.get(path);
 const assetURL=terrariaResolvedAssetURL(path);if(!assetURL){const missing=Promise.resolve(null);textureCache.set(path,missing);return missing;}
 const p=new Promise(resolve=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>resolve(null);im.src=assetURL;});
 textureCache.set(path,p);return p;
}
async function drawFrame(target,path,tint,sx=0,sy=0,dx=0,dy=0,tintMode="multiply"){
 const im=await loadTexture(path);if(!im)return false;
 const w=Math.min(40,im.width-sx),h=Math.min(56,im.height-sy);if(w<=0||h<=0)return false;
 const tmp=document.createElement("canvas");tmp.width=40;tmp.height=56;
 const t=tmp.getContext("2d",{willReadFrequently:true});
 t.clearRect(0,0,40,56);t.drawImage(im,sx,sy,w,h,0,0,w,h);
 if(tint){
  // Match Terraria/TEdit: multiply the decoded source RGB by the saved player tint.
  // Canvas ImageData is already un-premultiplied, so alpha must remain unchanged.
  const image=t.getImageData(0,0,w,h),px=image.data;
  const tr=Math.max(0,Math.min(255,Number(tint.R)||0));
  const tg=Math.max(0,Math.min(255,Number(tint.G)||0));
  const tb=Math.max(0,Math.min(255,Number(tint.B)||0));
  for(let i=0;i<px.length;i+=4){
   if(px[i+3]===0)continue;
   if(tintMode==="hair-dye"){
    // Hair Dye replaces the hair hue while retaining Sprite luminance and shading.
    const luminance=(px[i]*0.299+px[i+1]*0.587+px[i+2]*0.114)/255;
    const shade=0.28+luminance*0.72;
    px[i]=Math.round(tr*shade);
    px[i+1]=Math.round(tg*shade);
    px[i+2]=Math.round(tb*shade);
   }else{
    px[i]=Math.round(px[i]*tr/255);
    px[i+1]=Math.round(px[i+1]*tg/255);
    px[i+2]=Math.round(px[i+2]*tb/255);
   }
  }
  t.putImageData(image,0,0);
 }
 // Composite parts have per-layer destination offsets in Terraria.
 // Drawing the whole 40x56 frame at (0,0) misaligns front/back arms.
 target.drawImage(tmp,dx,dy);return true;
}
function wingFrameCount(id){
 if([22,43,44].includes(id))return 7;
 if([34,39,45].includes(id))return 6;
 if([48,51].includes(id))return 8;
 if([47,49,50].includes(id))return 11;
 if(id===40)return 14;
 return 4;
}
// Keep Terraria's native wing textures; only Empress Wings need the static color shader.
// No artificial bloom/glow is drawn around any wing.
const WING_GLOW_PRESETS={
 44:{padding:8,glowAlpha:0,coreAlpha:0,sheenAlpha:1,blur:0,colors:["#A43CFF","#773DE8","#503DD6","#345CEB","#25B8F5","#36D9F2"]}
};
function wingPreviewFrame(id){
 // Empress Wings use the fully folded, close-to-body pose (frame 4).
 return id===44?4:0;
}
function getWingGlowCanvas(texture,wingId,sourceY,frameHeight){
 const preset=WING_GLOW_PRESETS[wingId];if(!preset)return null;
 const key=wingId+":"+texture.width+"x"+texture.height+":"+sourceY+":"+frameHeight;
 if(wingGlowCanvasCache.has(key))return wingGlowCanvasCache.get(key);
 const glow=document.createElement("canvas");
 glow.width=texture.width;glow.height=frameHeight;
 const g=glow.getContext("2d");
 g.clearRect(0,0,glow.width,glow.height);
 g.drawImage(texture,0,sourceY,texture.width,frameHeight,0,0,glow.width,glow.height);
 g.globalCompositeOperation="source-in";
 const colorBounds=wingId===44?textureAlphaBounds(texture,texture.width,frameHeight,sourceY):{left:0,right:glow.width};
 const gradient=wingId===44?g.createLinearGradient(0,0,0,frameHeight):g.createLinearGradient(colorBounds.left,0,Math.max(colorBounds.left+1,colorBounds.right),frameHeight);
 preset.colors.forEach((color,index)=>{
  gradient.addColorStop(index/Math.max(1,preset.colors.length-1),color);
 });
 g.fillStyle=gradient;g.fillRect(0,0,glow.width,glow.height);
 wingGlowCanvasCache.set(key,glow);
 return glow;
}
function drawWingGlow(target,texture,wingId,sourceY,drawX,drawY,width,height){
 // Empress Wings use a color-only rainbow shader; never draw a bloom layer for them.
 if(wingId===44)return;
 const preset=WING_GLOW_PRESETS[wingId];if(!preset)return;
 const glow=getWingGlowCanvas(texture,wingId,sourceY,height);if(!glow)return;
 target.save();
 target.setTransform(1,0,0,1,0,0);
 target.globalCompositeOperation="screen";
 target.globalAlpha=preset.glowAlpha;
 target.filter="blur("+preset.blur+"px)";
 target.drawImage(glow,drawX-3,drawY-3,width+6,height+6);
 target.globalAlpha=preset.coreAlpha;
 target.filter="blur("+Math.max(1,preset.blur*.36)+"px)";
 target.drawImage(glow,drawX-1,drawY-1,width+2,height+2);
 target.restore();
}
function drawWingSheen(target,texture,wingId,sourceY,drawX,drawY,width,height){
 const preset=WING_GLOW_PRESETS[wingId];if(!preset)return;
 const glow=getWingGlowCanvas(texture,wingId,sourceY,height);if(!glow)return;
 target.save();
 target.setTransform(1,0,0,1,0,0);
 target.globalCompositeOperation="source-atop";
 target.globalAlpha=preset.sheenAlpha;
 target.filter="none";
 target.drawImage(glow,drawX,drawY,width,height);
 target.restore();
}
function wingOffset(id){
 switch(id){
  case 5:return {x:4,y:-4};
  case 12:return {x:-1,y:-1};
  case 22:return {x:0,y:24};
  case 27:return {x:3,y:0};
  case 28:return {x:0,y:17};
  case 39:return {x:-6,y:-7};
  case 40:return {x:-4,y:0};
  case 41:return {x:-1,y:0};
  case 43:return {x:-5,y:-7};
  case 45:return {x:0,y:20};
  default:return {x:0,y:0};
 }
}
function textureAlphaBounds(texture,width,height,sourceY=0){
 const probe=document.createElement("canvas");
 probe.width=width;probe.height=height;
 const pctx=probe.getContext("2d",{willReadFrequently:true});
 pctx.clearRect(0,0,width,height);
 pctx.drawImage(texture,0,sourceY,width,height,0,0,width,height);
 const pixels=pctx.getImageData(0,0,width,height).data;
 let left=width,top=height,right=0,bottom=0,found=false;
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  if(pixels[(y*width+x)*4+3]===0)continue;
  found=true;
  if(x<left)left=x;if(x+1>right)right=x+1;
  if(y<top)top=y;if(y+1>bottom)bottom=y+1;
 }
 return found?{left,top,right,bottom}:{left:0,top:0,right:width,bottom:height};
}
function wingSheetAlphaBounds(texture,wingId,width,frameHeight){
 const key=wingId+":"+texture.width+"x"+texture.height+":"+frameHeight;
 if(wingFrameBoundsCache.has(key))return wingFrameBoundsCache.get(key);
 let left=width,top=frameHeight,right=0,bottom=0,found=false;
 const count=wingFrameCount(wingId);
 for(let frame=0;frame<count;frame++){
  const bounds=textureAlphaBounds(texture,width,frameHeight,frame*frameHeight);
  if(bounds.right<=bounds.left||bounds.bottom<=bounds.top)continue;
  found=true;
  left=Math.min(left,bounds.left);top=Math.min(top,bounds.top);
  right=Math.max(right,bounds.right);bottom=Math.max(bottom,bounds.bottom);
 }
 const result=found?{left,top,right,bottom}:{left:0,top:0,right:width,bottom:frameHeight};
 wingFrameBoundsCache.set(key,result);
 return result;
}
async function drawAccessoryFrame(target,path,frame=0,frameHeight=56){
 const im=await loadTexture(path);if(!im)return false;
 const sourceY=frame*frameHeight;
 const w=im.width,h=Math.min(frameHeight,im.height-sourceY);
 if(h<=0)return false;
 const dx=Math.round((40-w)/2);
 target.drawImage(im,0,sourceY,w,h,dx,0,w,h);return true;
}
const HAIR_DYE_NAMES=["No Hair Dye","Life Hair Dye","Mana Hair Dye","Depth Hair Dye","Money Hair Dye","Time Hair Dye","Team Hair Dye","Biome Hair Dye","Party Hair Dye","Rainbow Hair Dye","Speed Hair Dye","Martian Hair Dye","Twilight Hair Dye"];
const HAIR_DYE_ANIMATED_IDS=new Set([5,8,9,12]);
let hairDyeAnimationFrame=0,hairDyeAnimationLast=0,hairDyeAnimationBusy=false;
function hairDyeName(value){
 const id=Math.max(0,Math.floor(Number(value)||0));
 return HAIR_DYE_NAMES[id]||("Unsupported shader ID: "+id);
}
function updateHairDyeEffectLabel(){
 const label=document.getElementById("hairDyeEffectLabel");
 if(label&&player)label.textContent=typeof translateWebText==="function"?translateWebText(hairDyeName(player.HairDye)):hairDyeName(player.HairDye);
}
function mixHairDyeColor(a,b,t){
 const f=Math.max(0,Math.min(1,Number(t)||0));
 return {R:Math.round(a[0]+(b[0]-a[0])*f),G:Math.round(a[1]+(b[1]-a[1])*f),B:Math.round(a[2]+(b[2]-a[2])*f)};
}
function cycleHairDyePalette(colors,now,duration=2400){
 const phase=((now/Math.max(1,duration))%colors.length+colors.length)%colors.length;
 const index=Math.floor(phase),fraction=phase-index;
 return mixHairDyeColor(colors[index],colors[(index+1)%colors.length],fraction);
}
function hairDyeHueColor(hue){
 const h=((hue%1)+1)%1,s=1,l=.55,c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs((h*6)%2-1)),m=l-c/2;
 let r=0,g=0,b=0;
 switch(Math.floor(h*6)%6){
  case 0:r=c;g=x;break;case 1:r=x;g=c;break;case 2:g=c;b=x;break;
  case 3:g=x;b=c;break;case 4:r=x;b=c;break;default:r=c;b=x;break;
 }
 return {R:Math.round((r+m)*255),G:Math.round((g+m)*255),B:Math.round((b+m)*255)};
}
function playerCoinValue(p){
 let total=0;
 for(const slot of (Array.isArray(p.Inventory)?p.Inventory.slice(0,54):[])){
  const id=Number(slot?.ID||0),count=Math.max(0,Number(slot?.Stack)||0);
  if(id===71)total+=count;
  else if(id===72)total+=count*100;
  else if(id===73)total+=count*10000;
  else if(id===74)total+=count*1000000;
 }
 return total;
}
function getHairDyeColor(p,now=performance.now()){
 const shader=Math.floor(Number(p.HairDye)||0);
 const base={R:Number(p.HairColor?.R??255),G:Number(p.HairColor?.G??255),B:Number(p.HairColor?.B??255)};
 const ratio=(value,max)=>Math.max(0,Math.min(1,(Number(max)>0?Number(value)/Number(max):0)));
 switch(shader){
  case 1:return mixHairDyeColor([12,2,4],[255,28,28],ratio(p.Health,p.HealthMax));
  case 2:return mixHairDyeColor([255,255,255],[40,110,255],ratio(p.Mana,p.ManaMax));
  case 3:{
   // The .plr file has no world position. Use Terraria's Surface-layer color as the neutral preview.
   const depth=String(p.PreviewDepthLayer||"surface").toLowerCase();
   const depthColors={space:[45,115,255],surface:[55,190,105],underground:[135,85,45],cavern:[145,145,150],underworld:[235,55,45]};
   const color=depthColors[depth]||depthColors.surface;
   return {R:color[0],G:color[1],B:color[2]};
  }
  case 4:{
   const value=Math.min(2000000,playerCoinValue(p));
   const progress=Math.log10(value+1)/Math.log10(2000001)*3;
   const palette=[[175,105,65],[185,195,205],[250,205,65],[205,230,255]];
   const index=Math.min(2,Math.floor(progress));
   return mixHairDyeColor(palette[index],palette[index+1],progress-index);
  }
  case 5:{
   // Terraria Time Hair Dye moves through a full 24-minute world-day. If no world clock
   // is available in the .plr, run a 24-minute preview cycle while the dye is displayed.
   const phase=((Number.isFinite(Number(p.PreviewWorldTime))?Number(p.PreviewWorldTime)*60000:now)%1440000+1440000)%1440000/1440000;
   const stops=[
    [0,[115,195,255]],[.0625,[115,195,255]],[.3125,[70,205,115]],
    [.5625,[245,220,55]],[.6875,[245,90,55]],[.8125,[165,80,205]],
    [.9375,[45,65,155]],[1,[115,195,255]]
   ];
   let index=0;
   while(index<stops.length-2&&phase>stops[index+1][0])index++;
   const start=stops[index],end=stops[index+1];
   const fraction=Math.max(0,Math.min(1,(phase-start[0])/(end[0]-start[0])));
   return mixHairDyeColor(start[1],end[1],fraction);
  }
  case 6:{
   const teams=[[255,255,255],[255,55,55],[65,225,95],[65,125,255],[255,225,65],[255,105,185]];
   const teamColor=teams[Math.max(0,Math.min(5,Number(p.Team)||0))];
   return {R:teamColor[0],G:teamColor[1],B:teamColor[2]};
  }
  case 7:{
   // Biome is a world property and is not saved in .plr. Forest is the neutral preview biome.
   const biome=String(p.PreviewBiome||"forest").toLowerCase();
   const biomeColors={forest:[70,190,80],desert:[245,220,70],jungle:[165,210,70],corruption:[145,75,205],crimson:[235,55,55],hallow:[95,195,255],snow:[235,245,255],cavern:[145,145,150],underworld:[145,145,150],aether:[255,125,195],mushroom:[70,190,80],space:[70,190,80],ocean:[70,190,80]};
   const color=biomeColors[biome]||biomeColors.forest;
   return {R:color[0],G:color[1],B:color[2]};
  }
  case 8:return {R:255,G:75,B:175};
  case 9:return hairDyeHueColor(now/5200);
  case 10:{
   // Speed Hair Dye is unchanged at a standstill and shifts toward teal as speed increases.
   const speed=Math.max(0,Number(p.PreviewSpeed)||0);
   return mixHairDyeColor([Number(base.R),Number(base.G),Number(base.B)],[25,220,205],Math.min(1,speed/30)*.82);
  }
  case 11:return mixHairDyeColor([base.R,base.G,base.B],[255,255,255],.38);
  case 12:return {R:135,G:65,B:205};
  default:return base;
 }
}
const HAIR_DYE_OPTIONS=[
 {shader:0,item:1990,name:"No Hair Dye"},
 {shader:1,item:1977,name:"Life Hair Dye"},
 {shader:2,item:1978,name:"Mana Hair Dye"},
 {shader:3,item:1979,name:"Depth Hair Dye"},
 {shader:4,item:1980,name:"Money Hair Dye"},
 {shader:5,item:1981,name:"Time Hair Dye"},
 {shader:6,item:1982,name:"Team Hair Dye"},
 {shader:7,item:1983,name:"Biome Hair Dye"},
 {shader:8,item:1984,name:"Party Hair Dye"},
 {shader:9,item:1985,name:"Rainbow Hair Dye"},
 {shader:10,item:1986,name:"Speed Hair Dye"},
 {shader:11,item:2863,name:"Martian Hair Dye"},
 {shader:12,item:3259,name:"Twilight Hair Dye"}
];
let hairDyeGalleryRenderSeq=0,hairDyeGalleryAnimationFrame=0,hairDyeGalleryAnimationLast=0,hairDyeGalleryAnimationBusy=false;
function updateHairDyeGallerySelection(){
 if(!player)return;
 const selected=Number(player.HairDye)||0;
 const buttons=[...document.querySelectorAll("#hairDyeGallery .hair-dye-option")];
 let selectedButton=null;
 buttons.forEach(button=>{
  const active=Number(button.dataset.hairDye)===selected;
  button.classList.toggle("selected",active);
  button.setAttribute("aria-pressed",String(active));
  button.setAttribute("aria-selected",String(active));
  if(active)selectedButton=button;
 });
 const name=document.getElementById("hairDyeSelectedName");
 const meta=document.getElementById("hairDyeSelectedMeta");
 if(name)name.textContent=selectedButton?.querySelector(".hair-dye-name")?.textContent||hairDyeName(selected);
 if(meta)meta.textContent="";
 const sourceIcon=selectedButton?.querySelector(".hair-dye-item-icon");
 const targetIcon=document.getElementById("hairDyeSelectedIcon");
 if(targetIcon){
  targetIcon.style.display=sourceIcon?"":"none";
  if(sourceIcon)targetIcon.src=sourceIcon.src;
 }
 const source=selectedButton?.querySelector(".hair-dye-thumb");
 const target=document.getElementById("hairDyeSelectedThumb");
 if(source&&target){
  const context=target.getContext("2d");
  context.clearRect(0,0,target.width,target.height);
  context.drawImage(source,0,0,target.width,target.height);
 }
 const wrapper=document.getElementById("hairDyeDropdown");
 const trigger=wrapper?.querySelector("[aria-haspopup='listbox']");
 if(trigger)trigger.setAttribute("aria-expanded",String(!!wrapper?.classList.contains("is-open")));
}async function renderHairDyeGalleryThumbnails(){
 const gallery=document.getElementById("hairDyeGallery");
 if(!gallery||!player)return;
 const token=++hairDyeGalleryRenderSeq;
 const p=player,style=Number(p.HairStyle)||0,now=performance.now();
 let path="assets/terraria/Player/Player_Hair_"+(style+1)+".png";
 let texture=await loadTexture(path);
 if(!texture){path="assets/terraria/Player/Player_HairAlt_"+(style+1)+".png";texture=await loadTexture(path);}
 if(token!==hairDyeGalleryRenderSeq||!texture)return;
 const buttons=[...gallery.querySelectorAll(".hair-dye-option")];
 await Promise.all(buttons.map(async button=>{
  const shader=Number(button.dataset.hairDye)||0;
  const thumb=button.querySelector(".hair-dye-thumb");
  if(!thumb)return;
  const color=shader===0?(p.HairColor||{R:255,G:255,B:255}):getHairDyeColor({...p,HairDye:shader},now);
  const context=thumb.getContext("2d");
  context.clearRect(0,0,thumb.width,thumb.height);
  await drawFrame(context,path,color,0,0,0,0,shader===0?"multiply":"hair-dye");
  if(shader===8||shader===12)drawHairDyeParticles(context,{HairDye:shader},now);
 }));
 if(token===hairDyeGalleryRenderSeq)updateHairDyeGallerySelection();
}
function stopHairDyeGalleryAnimation(){
 if(hairDyeGalleryAnimationFrame)cancelAnimationFrame(hairDyeGalleryAnimationFrame);
 hairDyeGalleryAnimationFrame=0;hairDyeGalleryAnimationLast=0;hairDyeGalleryAnimationBusy=false;
}
function syncHairDyeGalleryAnimation(){
 syncHairDyeAnimation();
}
function drawHairDyeParticles(target,p,now){
 const shader=Math.floor(Number(p.HairDye)||0);
 if(shader===8){
  const colors=["#ff4e8a","#ffd43b","#39d7f2","#a985ff","#72e28b","#ff9e42"];
  target.save();
  for(let i=0;i<10;i++){
   const phase=now/170+i*2.17;
   const x=Math.round(20+Math.sin(phase*.73)*23+Math.cos(phase*.31)*5);
   const y=Math.round(((now/105+i*9)%64)-4);
   target.globalAlpha=.8;
   target.fillStyle=colors[i%colors.length];
   target.fillRect(x,y,2,3);
  }
  target.restore();
 }else if(shader===12){
  target.save();
  for(let i=0;i<5;i++){
   const phase=now/520+i*Math.PI*2/5;
   const x=Math.round(20+Math.cos(phase)*14);
   const y=Math.round(7+Math.sin(phase*1.2)*10);
   const alpha=.45+((Math.sin(phase*2)+1)/2)*.55;
   target.globalAlpha=alpha;
   target.fillStyle=i%2?"#e6c9ff":"#ffffff";
   target.fillRect(x,y,2,2);
   target.fillRect(x-1,y+1,4,1);
   target.fillRect(x,y-1,1,4);
  }
  target.restore();
 }
}
function visibleAppearanceGalleryButtons(wrapperId,menuSelector,buttonSelector,canvasSelector="canvas"){
 const wrapper=document.getElementById(wrapperId);
 if(!wrapper?.classList.contains("is-open"))return [];
 const menu=wrapper.querySelector(menuSelector);
 if(!menu)return [];
 const bounds=menu.getBoundingClientRect();
 return Array.from(menu.querySelectorAll(buttonSelector)).filter(button=>{
  const thumb=button.querySelector(canvasSelector);
  if(!thumb)return false;
  const rect=thumb.getBoundingClientRect();
  return rect.width>0&&rect.height>0&&rect.right>bounds.left&&rect.left<bounds.right&&rect.bottom>bounds.top&&rect.top<bounds.bottom;
 });
}
async function renderAppearanceHairThumbnail(thumb,p,now=performance.now()){
 if(!thumb?.isConnected||!p)return;
 const style=Math.max(0,Math.min(228,Number(p.HairStyle)||0));
 const ctx=thumb.getContext("2d");
 if(style===228){ctx.clearRect(0,0,thumb.width,thumb.height);return;}
 let path="assets/terraria/Player/Player_Hair_"+(style+1)+".png";
 let texture=await loadTexture(path);
 if(!texture){path="assets/terraria/Player/Player_HairAlt_"+(style+1)+".png";texture=await loadTexture(path);}
 if(!texture||!thumb.isConnected)return;
 const shader=Math.floor(Number(p.HairDye)||0);
 ctx.clearRect(0,0,thumb.width,thumb.height);
 await drawFrame(ctx,path,getHairDyeColor(p,now),0,0,0,0,shader===0?"multiply":"hair-dye");
 if(shader===8||shader===12)drawHairDyeParticles(ctx,p,now);
}
async function renderAppearanceSelectedThumbnails(now=performance.now()){
 if(!player||activeTab!=="character")return;
 const jobs=[];
 const skinThumb=document.getElementById("skinVariantSelectedThumb");
 const hairStyleThumb=document.getElementById("hairStyleSelectedThumb");
 const hairDyeThumb=document.getElementById("hairDyeSelectedThumb");
 if(skinThumb)jobs.push(renderCharacterPreview(skinThumb,false,1,false,player,now));
 if(hairStyleThumb&&Number(player.HairStyle)!==228)jobs.push(renderAppearanceHairThumbnail(hairStyleThumb,player,now));
 if(hairDyeThumb)jobs.push(renderAppearanceHairThumbnail(hairDyeThumb,player,now));
 await Promise.all(jobs);
}
async function renderOpenAppearanceGalleryFrame(now=performance.now(),animatedDyesOnly=false){
 if(!player||activeTab!=="character")return;
 const p=player,jobs=[];
 const skinButtons=skinVariantGalleryRendering?[]:visibleAppearanceGalleryButtons("skinVariantDropdown",".skin-variant-dropdown-menu",".skin-variant-option");
 for(const button of skinButtons){
  const thumb=button.querySelector(".skin-variant-thumb");
  if(!thumb)continue;
  const variantPlayer={...p,SkinVariant:Number(button.dataset.skinVariant)};
  jobs.push(renderCharacterPreview(thumb,false,2.5,false,variantPlayer,now));
 }
 const hairButtons=visibleAppearanceGalleryButtons("hairStyleDropdown",".hair-style-dropdown-menu",".hair-style-option");
 for(const button of hairButtons){
  const thumb=button.querySelector(".hair-style-thumb");
  if(thumb)jobs.push(renderAppearanceHairThumbnail(thumb,{...p,HairStyle:Number(button.dataset.hairStyle)},now));
 }
 const dyeButtons=visibleAppearanceGalleryButtons("hairDyeDropdown",".hair-dye-dropdown-menu",".hair-dye-option");
 for(const button of dyeButtons){
  const shader=Number(button.dataset.hairDye)||0;
  if(animatedDyesOnly&&!HAIR_DYE_ANIMATED_IDS.has(shader))continue;
  const thumb=button.querySelector(".hair-dye-thumb");
  if(thumb)jobs.push(renderAppearanceHairThumbnail(thumb,{...p,HairDye:shader},now));
 }
 await Promise.all(jobs);
}
async function renderAppearanceGalleryAnimationFrame(now){
 const shader=Math.floor(Number(player?.HairDye)||0);
 const selectedDyeAnimated=HAIR_DYE_ANIMATED_IDS.has(shader);
 const dyeGalleryOpen=!!document.getElementById("hairDyeDropdown")?.classList.contains("is-open");
 const jobs=[];
 if(selectedDyeAnimated){
  jobs.push(renderCharacterPreview(canvas,showEquipmentInPreview,1,false,player,now));
  jobs.push(renderAppearanceSelectedThumbnails(now));
  jobs.push(renderOpenAppearanceGalleryFrame(now,true));
 }else if(dyeGalleryOpen){
  jobs.push(renderOpenAppearanceGalleryFrame(now,true));
 }
 await Promise.all(jobs);
}
function hasOpenCharacterAppearanceGallery(){
 return !!document.getElementById("hairDyeDropdown")?.classList.contains("is-open");
}
function stopHairDyeAnimation(){
 if(hairDyeAnimationFrame)cancelAnimationFrame(hairDyeAnimationFrame);
 hairDyeAnimationFrame=0;hairDyeAnimationLast=0;
}
function syncHairDyeAnimation(){
 const shader=Math.floor(Number(player?.HairDye)||0);
 const shouldAnimate=HAIR_DYE_ANIMATED_IDS.has(shader)||hasOpenCharacterAppearanceGallery();
 if(!player||activeTab!=="character"||!shouldAnimate||document.visibilityState==="hidden"){
  stopHairDyeAnimation();return;
 }
 if(hairDyeAnimationFrame)return;
 const tick=now=>{
  const currentShader=Math.floor(Number(player?.HairDye)||0);
  const stillNeeded=HAIR_DYE_ANIMATED_IDS.has(currentShader)||hasOpenCharacterAppearanceGallery();
  if(!player||activeTab!=="character"||!stillNeeded||document.visibilityState==="hidden"){
   hairDyeAnimationFrame=0;return;
  }
  hairDyeAnimationFrame=requestAnimationFrame(tick);
  if(now-hairDyeAnimationLast<125||hairDyeAnimationBusy)return;
  hairDyeAnimationLast=now;hairDyeAnimationBusy=true;
  renderAppearanceGalleryAnimationFrame(now).catch(err=>console.error("Appearance gallery animation failed",err)).finally(()=>{hairDyeAnimationBusy=false;});
 };
 hairDyeAnimationFrame=requestAnimationFrame(tick);
}
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"){syncHairDyeAnimation();syncHairDyeGalleryAnimation();}else{stopHairDyeAnimation();stopHairDyeGalleryAnimation();}});

async function renderCharacterPreview(outputCanvas=canvas,includeEquipment=showEquipmentInPreview,previewScale=1,previewCrop=false,renderPlayer=null,frameTime=performance.now()){
 const token=outputCanvas===canvas?++renderSeq:null;
 const p=renderPlayer||player;
 if(!p){const outputContext=outputCanvas.getContext("2d");outputContext.clearRect(0,0,outputCanvas.width,outputCanvas.height);return;}
 const v=Math.max(0,Math.min(11,Number(p.SkinVariant)||0));
 const female=[4,5,6,7,9].includes(v);
 const femaleRowOffset=female?2:0;

 // Match TEdit PlayerPreviewRenderer: Terraria composite frames are used only
 // for torso/shoulder/hands. Back and front arms use their regular frame (0,0).
 const torsoFrameX=0,torsoFrameY=femaleRowOffset*56;
 const shoulderFrameX=40,shoulderFrameY=(1+femaleRowOffset)*56;

 const targetCanvas=document.createElement("canvas");
 // Fixed preview canvas large enough for every Terraria equipment sprite.
 const PREVIEW_CANVAS_WIDTH=144,PREVIEW_CANVAS_HEIGHT=128;
 let target=null, previewOffsetX=Math.floor((PREVIEW_CANVAS_WIDTH-40)/2),previewOffsetY=Math.floor((PREVIEW_CANVAS_HEIGHT-56)/2),wingsTexture=null;

 // TEdit CopyVariant texture fallback for body parts that are not present
 // for every skin variant. Keep the requested variant first.
 const fallback={1:[1,0],2:[2,0],3:[3,0],4:[4,0],5:[5,4,0],6:[6,4,0],7:[7,4,0],8:[8,0],9:[9,4,0],10:[10,0],11:[11,10,0]};
 const variants=fallback[v]||[v];
 const body=async(part,tint,sx=0,sy=0,dx=0,dy=0)=>{
  for(const variant of variants){
   if(await drawFrame(target,"assets/terraria/Player/Player_"+variant+"_"+part+".png",tint,sx,sy,dx,dy))return true;
  }
  return false;
 };

 // Keep equipment data and textures available; the preview toggle controls whether visuals are drawn.
 const metaAt=i=>{if(!includeEquipment)return null;const id=Number(p.Armor?.[i]?.ID||0);return id?byId.get(id):null;};
 const pickArmor=(vanitySlot,armorSlot,key)=>{
  const vanity=metaAt(vanitySlot);if(Number(vanity?.[key])>0)return vanity;
  const equipped=metaAt(armorSlot);if(Number(equipped?.[key])>0)return equipped;
  return null;
 };
 const headMeta=pickArmor(10,0,"head");
 const bodyMeta=pickArmor(11,1,"body");
 const legsMeta=pickArmor(12,2,"legs");
 const head=Number(headMeta?.head||0);
 const torso=Number(bodyMeta?.body||0);
 const legs=Number(legsMeta?.legs||0);
 const hasBodyArmor=torso>0;
 const hasLegsArmor=legs>0;

 // Terraria vanity accessories override the matching functional accessory
 // for appearance only. Keep functional accessories when the vanity item has
 // no visible equipment layer of its own.
 const accessories={};
 const accessoryVisualKeys=["handOffSlot","wingSlot","backSlot","balloonSlot","shoeSlot","waistSlot","neckSlot","faceSlot","shieldSlot","handOnSlot","frontSlot"];
 for(let i=3;i<10;i++){
  const equipped=metaAt(i),vanity=metaAt(i+10);
  const hasVisual=m=>Boolean(m&&accessoryVisualKeys.some(k=>Number(m[k])>0));
  const m=hasVisual(vanity)?vanity:equipped;
  if(!m)continue;
  for(const k of accessoryVisualKeys)
   if(Number(m[k])>0)accessories[k]=Number(m[k]);
 }

 // Wings use Terraria's centered attachment point and their own frame sequence.
 // Empress uses only its folded display frame; other wings keep full-sheet bounds.
 const wingId=Number(accessories.wingSlot||0);
 let wingsFrameHeight=0,wingBounds=null,wingDrawX=0,wingDrawY=0,wingSourceFrame=wingPreviewFrame(wingId);
 if(wingId>0)wingsTexture=await loadTexture("assets/terraria/Accessories/Wings_"+wingId+".png?v=20261129-empress-folded-frame4");
 if(wingsTexture){
  const wingFrames=wingFrameCount(wingId);
  wingsFrameHeight=Math.floor(wingsTexture.height/wingFrames);
  wingSourceFrame=wingPreviewFrame(wingId);
  const sourceY=wingSourceFrame*wingsFrameHeight;
  // Empress uses bounds from its folded display frame, not the full animation sheet.
  wingBounds=wingId===44?textureAlphaBounds(wingsTexture,wingsTexture.width,wingsFrameHeight,sourceY):wingSheetAlphaBounds(wingsTexture,wingId,wingsTexture.width,wingsFrameHeight);
 }
 // Canvas dimensions are fixed from the start; toggling equipment never resizes it.
 targetCanvas.width=PREVIEW_CANVAS_WIDTH;
 targetCanvas.height=PREVIEW_CANVAS_HEIGHT;
 if(wingsTexture){
  const offset=wingOffset(wingId);
  // Keep every wing centered on the player inside the fixed equipment-safe canvas.
  wingDrawX=wingId===14?previewOffsetX-9:wingId===44?previewOffsetX+20+offset.x-(wingBounds.left+wingBounds.right)/2:previewOffsetX+20+offset.x-9-wingsTexture.width/2;
  wingDrawY=previewOffsetY+(wingId===14?2:Math.round(31+offset.y+2-wingsFrameHeight/2));
 }
 target=targetCanvas.getContext("2d");
 target.imageSmoothingEnabled=false;
 target.translate(previewOffsetX,previewOffsetY);

 const acc=async(k,prefix)=>{
  const id=Number(accessories[k]||0);
  if(!id)return;
  if(k==="wingSlot"){
   if(!wingsTexture)return;
   // Use the actual atlas frame without mirroring; Terraria's default facing
   // direction is already represented by the attachment offset above.
   target.save();
   target.setTransform(1,0,0,1,0,0);
   // Terraria draws Fairy Wings (slot 6) with color alpha 160, then applies 0.9 opacity.
   if(wingId===6)target.globalAlpha=(160/255)*0.9;
   drawWingGlow(target,wingsTexture,wingId,wingSourceFrame*wingsFrameHeight,wingDrawX,wingDrawY,wingsTexture.width,wingsFrameHeight);
   target.drawImage(wingsTexture,0,wingSourceFrame*wingsFrameHeight,wingsTexture.width,wingsFrameHeight,wingDrawX,wingDrawY,wingsTexture.width,wingsFrameHeight);
   drawWingSheen(target,wingsTexture,wingId,wingSourceFrame*wingsFrameHeight,wingDrawX,wingDrawY,wingsTexture.width,wingsFrameHeight);
   target.restore();
   return;
  }
  if(k==="balloonSlot"&&id===8){
   await drawAccessoryFrame(target,"assets/terraria/Accessories/Acc_Balloon_8.png",0,56);
   return;
  }
  await drawAccessoryFrame(target,"assets/terraria/Accessories/"+prefix+"_"+id+".png");
 };

 // 1) Back accessories are drawn before the character's front layers.
 // The left arm layers are intentionally deferred until the final composite pass.
 // Part 7 = arm skin, part 8 = undershirt sleeve, part 13 = shirt sleeve.
 const backArmFrameX=80,backArmFrameY=0;

 // 2) Back accessories: wings first, then back and balloon layers.
 await acc("wingSlot","Wings");
 await acc("backSlot","Acc_Back");
 await acc("balloonSlot","Acc_Balloon");

 // 3) Legs and feet use their traditional frames.
 await body(10,p.SkinColor);
 if(!hasLegsArmor){
  await body(11,p.PantsColor);
  await body(12,p.ShoeColor);
 }
 if(hasLegsArmor)await drawFrame(target,"assets/terraria/Armor_Legs/Armor_Legs_"+legs+".png",null);
 // Layer 14: accessory shoes overlay leg armor; long-coat skin follows at layer 15.
 await acc("shoeSlot","Acc_Shoes");
 if(!hasBodyArmor)await body(14,p.ShirtColor);

 // 4) Right/front arm skin is placed behind the torso.
 // Keep its horizontal offset at 14 px; torso and clothing render over it.
 await body(9,p.SkinColor,80,0,14,0);

 // 5) Torso skin uses the composite torso frame.
 await body(3,p.SkinColor,torsoFrameX,torsoFrameY);
 if(hasBodyArmor){
  let armorPath="assets/terraria/Armor/Armor_Female_"+torso+".png";
  let armor=female?await loadTexture(armorPath):null;
  if(!armor){
   armorPath="assets/terraria/Armor/Armor_"+torso+".png";
   armor=await loadTexture(armorPath);
  }
  if(armor)await drawFrame(target,armorPath,null);
 }else{
  // Terraria/TEdit draws shoulder clothing first, then torso clothing,
  // and finally the hand skin composite so both arms connect to the body.
  await body(4,p.UndershirtColor,shoulderFrameX,shoulderFrameY);
  await body(6,p.ShirtColor,shoulderFrameX,shoulderFrameY);
  await body(4,p.UndershirtColor,torsoFrameX,torsoFrameY);
  await body(6,p.ShirtColor,torsoFrameX,torsoFrameY);
  await body(5,p.SkinColor,torsoFrameX,torsoFrameY);
 }

 // Offhand equipment belongs over the torso, before waist and neck accessories.
 await acc("handOffSlot","Acc_HandsOff");

 // 5) Torso accessories.
 await acc("waistSlot","Acc_Waist");
 await acc("neckSlot","Acc_Neck");

 // 6) Head, face, hair, and head armor.
 await body(0,p.SkinColor);
 await body(1,null);
 await body(2,p.EyeColor);
 await body(15,p.SkinColor);
 const hairOK=!head||Boolean(headMeta?.drawFullHair||headMeta?.drawHatHair);
 let hairVisible=false;
 if(hairOK){
  const hairIndex=Number(p.HairStyle)+1;
  let hairPath="assets/terraria/Player/Player_Hair_"+hairIndex+".png";
  let hairTexture=await loadTexture(hairPath);
  if(!hairTexture){
   hairPath="assets/terraria/Player/Player_HairAlt_"+hairIndex+".png";
   hairTexture=await loadTexture(hairPath);
  }
  if(hairTexture){
   const hairShader=Math.floor(Number(p.HairDye)||0);
   const hairDyeColor=getHairDyeColor(p,frameTime);
   await drawFrame(target,hairPath,hairDyeColor,0,0,0,0,hairShader===0?"multiply":"hair-dye");
   hairVisible=true;
  }
 }
 if(head)await drawFrame(target,"assets/terraria/Armor_Head/Armor_Head_"+head+".png",null);
 // Face accessories are drawn above the head and helmet (Terraria layer 22).
 await acc("faceSlot","Acc_Face");

 // 7) Shield first, then the foreground arm composite.
 await acc("shieldSlot","Acc_Shield");
 // The right arm skin remains behind the torso at its established 14 px offset.
 // Keep the left/back-arm source frames, colors, and internal order unchanged.
 await body(7,p.SkinColor,backArmFrameX,backArmFrameY);
 if(!hasBodyArmor){
  await body(8,p.UndershirtColor,backArmFrameX,backArmFrameY);
  await body(13,p.ShirtColor,backArmFrameX,backArmFrameY);
 }

 // HandOn (Master Ninja Gear arm detail) must render above the arm composite.
 await acc("handOnSlot","Acc_HandsOn");
 await acc("frontSlot","Acc_Front");
 if(hairVisible||Number(p.HairDye)===8)drawHairDyeParticles(target,p,frameTime);

 if(outputCanvas!==canvas||token===renderSeq){
  if(previewCrop){
   outputCanvas.width=56;
   outputCanvas.height=56;
  }else if(outputCanvas.width!==targetCanvas.width||outputCanvas.height!==targetCanvas.height){
   outputCanvas.width=targetCanvas.width;
   outputCanvas.height=targetCanvas.height;
  }
  const outputContext=outputCanvas.getContext("2d");
  outputContext.imageSmoothingEnabled=false;
  outputContext.clearRect(0,0,outputCanvas.width,outputCanvas.height);
  if(previewCrop){
   // Show the complete in-game character sprite, including the offset arm,
   // rather than an isolated body-part crop.
   outputContext.drawImage(targetCanvas,previewOffsetX,previewOffsetY,56,56,0,0,56,56);
  }else{
   const thumbnailScale=Math.max(1,Number(previewScale)||1);
   const thumbnailWidth=targetCanvas.width*thumbnailScale;
   const thumbnailHeight=targetCanvas.height*thumbnailScale;
   outputContext.drawImage(targetCanvas,(outputCanvas.width-thumbnailWidth)/2,(outputCanvas.height-thumbnailHeight)/2,thumbnailWidth,thumbnailHeight);
  }
  if(outputCanvas===canvas){
   // Keep the current zoom level when equipment changes the preview canvas bounds.
   const profileCanvas=document.getElementById("characterProfileCanvas");
   if(profileCanvas){
    if(profileCanvas.width!==targetCanvas.width||profileCanvas.height!==targetCanvas.height){profileCanvas.width=targetCanvas.width;profileCanvas.height=targetCanvas.height;}
    const profileContext=profileCanvas.getContext("2d");profileContext.imageSmoothingEnabled=false;profileContext.clearRect(0,0,profileCanvas.width,profileCanvas.height);profileContext.drawImage(targetCanvas,0,0);
   }
   setZoom(zoom);
   document.getElementById("previewStatus").textContent="Live preview";
  }
 }
}
function drawPreview(){renderCharacterPreview().catch(err=>{console.error(err);document.getElementById("previewStatus").textContent="Preview unavailable";});}
function setZoom(v,manual=false){
 zoom=Math.min(1.5,Math.max(0.5,Math.round(Number(v)*10)/10));
 if(manual)previewZoomManual=true;
 const legacyCanvas=document.getElementById("playerCanvas");
 if(legacyCanvas){
  legacyCanvas.style.width=(legacyCanvas.width*zoom)+"px";
  legacyCanvas.style.height=(legacyCanvas.height*zoom)+"px";
 }
 const zoomText=Math.round(zoom*100)+"%";
 const sidebarZoom=document.getElementById("previewZoom");
 if(sidebarZoom)sidebarZoom.textContent=zoomText;
 const profileZoom=document.getElementById("profileZoom");
 if(profileZoom)profileZoom.textContent=zoomText;
 const profileCanvas=document.getElementById("characterProfileCanvas");
 if(profileCanvas){
  const sourceWidth=Math.max(1,profileCanvas.width);
  const sourceHeight=Math.max(1,profileCanvas.height);
  const stage=profileCanvas.closest(".character-portrait-stage");
  const stageWidth=stage?Math.max(1,stage.clientWidth):220;
  // Keep the sprite-to-frame ratio identical across screen sizes.
  // 2.5x is the reference scale at a 220px square preview width.
  const baseScale=2.2*(stageWidth/220);
  profileCanvas.style.width=(sourceWidth*baseScale)+"px";
  profileCanvas.style.height=(sourceHeight*baseScale)+"px";
  profileCanvas.style.maxWidth="none";
  profileCanvas.style.maxHeight="none";
  profileCanvas.style.transformOrigin="center center";
  profileCanvas.style.transform="scale("+zoom+")";
  profileCanvas.style.flex="0 0 auto";
  if(stage){
   stage.style.display="flex";
   stage.style.alignItems="center";
   stage.style.justifyContent="center";
   stage.style.overflow="hidden";
  }
 }
 const resetLabel=document.getElementById("profileZoomReset");
 if(resetLabel)resetLabel.textContent=WEB_SETTINGS.lang==="en"?"Reset":"รีเซ็ต";
}
function bindProfileZoomControls(){
 const smaller=document.getElementById("profileZoomSmaller");
 const larger=document.getElementById("profileZoomLarger");
 const reset=document.getElementById("profileZoomReset");
 if(smaller)smaller.onclick=event=>{
  event.preventDefault();event.stopPropagation();
  setZoom(Math.max(0.5,Math.round((zoom-0.1)*10)/10),true);
 };
 if(larger)larger.onclick=event=>{
  event.preventDefault();event.stopPropagation();
  setZoom(Math.min(1.5,Math.round((zoom+0.1)*10)/10),true);
 };
 if(reset)reset.onclick=event=>{
  event.preventDefault();event.stopPropagation();
  previewZoomManual=false;
  setZoom(1);
 };
 if(!profileZoomResizeBound){
  window.addEventListener("resize",()=>setZoom(zoom),{passive:true});
  profileZoomResizeBound=true;
 }
 setZoom(zoom);
}
document.getElementById("previewSmaller").addEventListener("click",()=>setZoom(Math.max(0.5,Math.round((zoom-0.1)*10)/10),true));
document.getElementById("previewLarger").addEventListener("click",()=>setZoom(Math.min(1.5,Math.round((zoom+0.1)*10)/10),true));
document.getElementById("previewReset").addEventListener("click",()=>{previewZoomManual=false;setZoom(1);});
async function initializeWASM(){
 const controls=["openBtn","welcomeOpen","reloadBtn"].map(id=>document.getElementById(id)).filter(Boolean);
 controls.forEach(control=>control.disabled=true);input.disabled=true;
 status.textContent=translateWebText("Loading in-browser editor…");
 try{
  if(typeof Go!=="function"||typeof WebAssembly==="undefined")throw new Error("This browser does not support Go WebAssembly.");
  const go=new Go();
  const response=await fetch("tfa-terra-edit.wasm",{cache:"no-cache"});
  if(!response.ok)throw new Error("Could not load the Go WebAssembly module ("+response.status+").");
  const result=await WebAssembly.instantiate(await response.arrayBuffer(),go.importObject);
  go.run(result.instance).catch(error=>console.error("TFA WebAssembly runtime stopped:",error));
  const deadline=Date.now()+30000;
  while(!window.TFAWASMReady){
   if(Date.now()>deadline)throw new Error("Go WebAssembly startup timed out.");
   await new Promise(resolve=>setTimeout(resolve,50));
  }
  wasmReady=true;controls.forEach(control=>control.disabled=false);input.disabled=false;
  status.textContent=translateWebText("TFA Terra-Edit · พร้อมใช้งาน");
  note("Go WebAssembly ready · Files stay on this device","success");
 }catch(error){
  wasmReady=false;status.textContent=translateWebText("WebAssembly failed to load");
  note(error.message||"WebAssembly failed to load","error");
 }
}

// Web settings: English and Dark are the first-run defaults; keep explicit user choices.
const savedWebLanguage=localStorage.getItem("terraEdit.lang");
const savedWebTheme=localStorage.getItem("terraEdit.theme");
const WEB_SETTINGS={lang:savedWebLanguage==="th"?"th":"en",theme:savedWebTheme==="light"?"light":savedWebTheme==="terra"?"terra":"dark"};
if(savedWebLanguage===null)localStorage.setItem("terraEdit.lang","en");
if(savedWebTheme===null)localStorage.setItem("terraEdit.theme","dark");
const webSettingsBtn=document.getElementById("webSettingsBtn"),webSettingsMenu=document.getElementById("webSettingsMenu");
const webLanguage=document.getElementById("webLanguage"),webTheme=document.getElementById("webTheme");
webLanguage.value=WEB_SETTINGS.lang;webTheme.value=WEB_SETTINGS.theme;
const WEB_TEXT={
 "ตัวละคร":"Character","ข้อมูลพื้นฐานและค่าสถานะ":"Basic information and stats","ข้อมูลพื้นฐาน รูปลักษณ์ และค่าสถานะ":"Basic info, appearance and stats","Inventory":"Inventory","กระเป๋าหลัก เงิน และกระสุน":"Inventory, coins and ammo","Equipment":"Equipment","ชุดเกราะ เครื่องประดับ และอุปกรณ์เสริม":"Armor, accessories and equipment","Storage":"Storage","คลังเก็บของ":"Storage","Buffs":"Buffs","สถานะและระยะเวลาของบัฟ":"Buffs and durations","Spawn points":"Spawn points","จุดเกิดที่บันทึกไว้":"Saved spawn points","เปิด .plr":"Open .plr","ส่งออก .plr":"Export .plr","ส่งออก .plr *":"Export .plr *","TFA Terra-Edit · พร้อมใช้งาน":"TFA Terra-Edit · Ready","Local backend · เชื่อมต่อแล้ว":"Local backend · Connected","เปิดไฟล์ตัวละคร .plr":"Open player file .plr","Terraria Player Editor":"Terraria Player Editor","แก้ไขข้อมูลตัวละคร จัดการไอเทม อุปกรณ์ และคลังเก็บของ":"Edit player data, items, equipment and storage","ไฟล์จะถูกประมวลผลในหน่วยความจำและไม่ถูกบันทึกโดย TFA Terra-Edit":"Files are processed in memory and are not saved by TFA Terra-Edit","ต้นฉบับจะไม่ถูกเขียนทับ · ส่งออกเป็นไฟล์สำเนาใหม่":"Original file is not overwritten · export creates a new copy","เปิดไฟล์ตัวละคร .plr":"Open player .plr file","เปิดไฟล์สำเร็จ":"File opened successfully","Player Preview":"Player Preview","รอไฟล์":"Waiting for file","รีเซ็ต":"Reset","ย่อ":"Zoom out","ขยาย":"Zoom in","เปลี่ยนไฟล์":"Change file","File Safety":"File Safety","ต้นฉบับอยู่ในหน่วยความจำแบบอ่านอย่างเดียว การส่งออกจะสร้างไฟล์ใหม่และตรวจสอบหลังเข้ารหัส":"Original held read-only in memory; exports are validated","ประมวลผลภายในเครื่อง":"Processed locally","เปิดไฟล์แล้ว · ไม่มีการแก้ไขค้าง":"File open · No pending edits","มีการแก้ไขที่ยังไม่ส่งออก":"Unsaved changes","กำลังประมวลผล…":"Processing…","กำลังบันทึก…":"Exporting…","Local editor · Ready":"Local editor · Ready","Settings":"Settings","การตั้งค่าเว็บ":"Web Settings","ภาษา":"Language","ธีม":"Theme","มืด":"Dark","สว่าง":"Light","อังกฤษ":"English","ไทย":"Thai"};
const WEB_TEXT_TH={"Character":"ตัวละคร","Basic information and stats":"ข้อมูลพื้นฐานและค่าสถานะ","Basic info, appearance and stats":"ข้อมูลพื้นฐาน รูปลักษณ์ และค่าสถานะ","Inventory":"Inventory","Equipment":"Equipment","Armor, accessories and equipment":"ชุดเกราะ เครื่องประดับ และอุปกรณ์เสริม","Storage":"Storage","Buffs":"Buffs","Spawn points":"Spawn points","Open .plr":"เปิด .plr","Export .plr":"ส่งออก .plr","Local editor · Ready":"TFA Terra-Edit · พร้อมใช้งาน","Local backend · Connected":"Local backend · เชื่อมต่อแล้ว","Open player file .plr":"เปิดไฟล์ตัวละคร .plr","Reset":"รีเซ็ต","Zoom out":"ย่อ","Zoom in":"ขยาย","Waiting for file":"รอไฟล์","File Safety":"File Safety","Settings":"ตั้งค่า","Web Settings":"การตั้งค่าเว็บ","Language":"ภาษา","Theme":"ธีม","Dark":"มืด","Light":"สว่าง","English":"อังกฤษ","Thai":"ไทย","Original file is not overwritten · export creates a new copy":"ต้นฉบับจะไม่ถูกเขียนทับ · ส่งออกเป็นไฟล์สำเนาใหม่","Files are processed in memory and are not saved by TFA Terra-Edit":"ไฟล์จะถูกประมวลผลในหน่วยความจำและไม่ถูกบันทึกโดย TFA Terra-Edit","Edit player data, items, equipment and storage":"แก้ไขข้อมูลตัวละคร จัดการไอเทม อุปกรณ์ และคลังเก็บของ","Saved spawn points":"จุดเกิดที่บันทึกไว้","Buffs and durations":"สถานะและระยะเวลาของบัฟ","Storage":"คลังเก็บของ","Inventory, coins and ammo":"กระเป๋าหลัก เงิน และกระสุน","Ready":"พร้อมใช้งาน"};
Object.assign(WEB_TEXT,{
 "ข้อมูลผู้เล่น":"Player information","ชื่อผู้เล่น":"Player name","ระดับความยาก":"Difficulty","ทีม":"Team","ไม่มีในไฟล์เวอร์ชันนี้":"Not available in this file version","รหัสสีย้อมผม":"Hair dye ID","รูปแบบตัวละคร / เพศ":"Skin variant / Gender","เวลาเล่น":"Play time","พลังชีวิตและมานา":"Health & Mana","แก้ไขได้ทันที":"Editable immediately","สีรูปลักษณ์":"Appearance colors","พรีวิวอัปเดตทันที":"Preview updates instantly","สีผม":"Hair color","สีผิว":"Skin color","สีตา":"Eye color","สีเสื้อ":"Shirt color","สีเสื้อชั้นใน":"Undershirt color","สีกางเกง":"Pants color","สีรองเท้า":"Shoe color","ความคืบหน้า":"Progress","อ่านจากไฟล์ต้นฉบับ":"Read from original file","ช่องเครื่องประดับเพิ่มเติม":"Extra accessory slot","ปลดล็อก":"Unlocked","ล็อก":"Locked","คบเพลิงไบโอม":"Biome torches","จำนวนครั้งที่ตายใน PVE":"PVE deaths","ช่องเก็บของ":"Inventory slots","ช่องเก็บของหลัก":"Main inventory","เหรียญ":"Coins","กระสุน":"Ammo","ชุดเกราะและเครื่องประดับ":"Armor & accessories","เครื่องประดับ / ชุดเกราะ":"Armor / accessories","ชุดแฟชั่น":"Vanity","สีย้อมอุปกรณ์":"Equipment dyes","ช่องสีย้อม":"Dye slots","อุปกรณ์เบ็ดเตล็ด":"Misc equipment","สัตว์เลี้ยง · รถราง · พาหนะ · ตะขอ":"Pets · Minecart · Mount · Hook","ตัวแก้ไขช่องที่เลือก":"Selected slot editor","จำนวนไอเทมซ้อน":"Stack count","รหัส Prefix":"Prefix ID","ไอเทมโปรด":"Favorite item","ล้างช่อง":"Clear slot","ค้นหาชื่อหรือ Item ID…":"Search name or Item ID…","ไม่พบไอเทม":"No items found","คลังเก็บของ":"Storage containers","ช่องคลังเก็บของ":"Storage slots","กระเป๋ากระปุกออมสิน":"Piggy Bank","ตู้เซฟ":"Safe","เตาหลอมผู้พิทักษ์":"Defender's Forge","คลังสุญญะ":"Void Vault","Buff และ Debuff":"Buff & debuff slots","60 ticks = 1 วินาที":"60 ticks = 1 second","แก้ไข Buff ID และระยะเวลาได้โดยตรง ใช้ ID ที่ถูกต้องของเกมเท่านั้น":"Edit Buff IDs and durations directly. Use valid in-game IDs only.","ไม่มีจุดเกิดที่บันทึกไว้":"No saved spawn points","โลก":"World","แสดงจุดเกิดที่อ่านจากไฟล์ได้ รุ่นนี้ยังไม่เปิดแก้ตำแหน่งหรือเพิ่ม/ลบ เพื่อป้องกันการเปลี่ยนโครงสร้างข้อมูลแบบแปรผัน":"Saved spawn points are read from the player file. Editing is disabled for this version to protect variable-length data.","โปรดเลือกไฟล์ผู้เล่น Terraria .plr หรือไฟล์สำรอง":"Choose a Terraria player .plr file or backup file.","ขนาดไฟล์ไม่อยู่ในช่วงที่รองรับ (32 bytes–32 MB)":"File size is outside the supported range (32 bytes–32 MB).","กำลังอ่านและตรวจสอบโครงสร้างไฟล์ภายในเครื่อง…":"Reading and validating the player file locally…","กำลังสร้างไฟล์สำเนาและตรวจสอบข้อมูลหลังเข้ารหัส…":"Creating a copy and validating the encrypted output…","อ่านไฟล์สำเร็จ":"File loaded successfully","ส่งออกไม่สำเร็จ":"Export failed","เกิดข้อผิดพลาดระหว่างอ่านไฟล์":"An error occurred while reading the file","เกิดข้อผิดพลาดขณะส่งออก":"An error occurred while exporting","โหลดฐานข้อมูล data/items.json ไม่สำเร็จ":"Could not load item database data/items.json","ล้างช่อง":"Clear slot","ล้างประวัติ":"Clear history","ตัวละคร":"Character","ข้อมูลพื้นฐาน รูปลักษณ์ และค่าสถานะ":"Basic info, appearance and stats","กระเป๋าหลัก เงิน และกระสุน":"Inventory, coins and ammo","ชุดเกราะ เครื่องประดับ และอุปกรณ์เสริม":"Armor, accessories and equipment","จุดเกิดที่บันทึกไว้":"Saved spawn points","สถานะและระยะเวลาของบัฟ":"Buffs and durations","รอไฟล์":"Waiting for file","รีเซ็ต":"Reset","เปิด .plr":"Open .plr","ส่งออก .plr":"Export .plr","ตั้งค่า":"Settings","การตั้งค่าเว็บ":"Web Settings","ภาษา":"Language","ธีม":"Theme","สว่าง":"Light","มืด":"Dark","ไทย":"Thai","อังกฤษ":"English"
});
Object.assign(WEB_TEXT,{"ประมวลผลภายในเบราว์เซอร์":"Processed in your browser"});
Object.assign(WEB_TEXT_TH,{"Processed in your browser":"ประมวลผลภายในเบราว์เซอร์"});
Object.assign(WEB_TEXT_TH,{"TFA Terra-Edit · Ready":"TFA Terra-Edit · พร้อมใช้งาน","Files are processed in memory and are not saved by TFA Terra-Edit":"ไฟล์จะถูกประมวลผลในหน่วยความจำและไม่ถูกบันทึกโดย TFA Terra-Edit"});
Object.assign(WEB_TEXT_TH,{
 "Player information":"ข้อมูลผู้เล่น","Player name":"ชื่อผู้เล่น","Difficulty":"ระดับความยาก","Team":"ทีม","Not available in this file version":"ไม่มีในไฟล์เวอร์ชันนี้","Hair dye ID":"รหัสสีย้อมผม","Skin variant / Gender":"รูปแบบตัวละคร / เพศ","Play time":"เวลาเล่น","Health & Mana":"พลังชีวิตและมานา","Editable immediately":"แก้ไขได้ทันที","Appearance colors":"สีรูปลักษณ์","Preview updates instantly":"พรีวิวอัปเดตทันที","Hair":"สีผม","Skin":"สีผิว","Eye":"สีตา","Shirt":"สีเสื้อ","Undershirt":"สีเสื้อชั้นใน","Pants":"สีกางเกง","Shoe":"สีรองเท้า","Progress":"ความคืบหน้า","Read from original file":"อ่านจากไฟล์ต้นฉบับ","Extra accessory slot":"ช่องเครื่องประดับเพิ่มเติม","Unlocked":"ปลดล็อก","Locked":"ล็อก","Biome torches":"คบเพลิงไบโอม","PVE deaths":"จำนวนครั้งที่ตายใน PVE","Inventory slots":"ช่องเก็บของ","Main inventory":"ช่องเก็บของหลัก","Coins":"เหรียญ","Ammo":"กระสุน","Armor & accessories":"ชุดเกราะและเครื่องประดับ","Armor / accessories":"เครื่องประดับ / ชุดเกราะ","Vanity":"ชุดแฟชั่น","Equipment dyes":"สีย้อมอุปกรณ์","Dye slots":"ช่องสีย้อม","Misc equipment":"อุปกรณ์เบ็ดเตล็ด","Pets · Minecart · Mount · Hook":"สัตว์เลี้ยง · รถราง · พาหนะ · ตะขอ","Selected slot editor":"ตัวแก้ไขช่องที่เลือก","Stack count":"จำนวนไอเทมซ้อน","Prefix ID":"รหัส Prefix","Favorite item":"ไอเทมโปรด","Clear slot":"ล้างช่อง","Search name or Item ID…":"ค้นหาชื่อหรือ Item ID…","No items found":"ไม่พบไอเทม","Storage containers":"คลังเก็บของ","Storage slots":"ช่องคลังเก็บของ","Piggy Bank":"กระเป๋ากระปุกออมสิน","Safe":"ตู้เซฟ","Defender's Forge":"เตาหลอมผู้พิทักษ์","Void Vault":"คลังสุญญะ","Buff & debuff slots":"Buff และ Debuff","60 ticks = 1 second":"60 ticks = 1 วินาที","Edit Buff IDs and durations directly. Use valid in-game IDs only.":"แก้ไข Buff ID และระยะเวลาได้โดยตรง ใช้ ID ที่ถูกต้องของเกมเท่านั้น","No saved spawn points":"ไม่มีจุดเกิดที่บันทึกไว้","World":"โลก","Saved spawn points are read from the player file. Editing is disabled for this version to protect variable-length data.":"แสดงจุดเกิดที่อ่านจากไฟล์ได้ รุ่นนี้ยังไม่เปิดแก้ตำแหน่งหรือเพิ่ม/ลบ เพื่อป้องกันการเปลี่ยนโครงสร้างข้อมูลแบบแปรผัน","Choose a Terraria player .plr file or backup file.":"โปรดเลือกไฟล์ผู้เล่น Terraria .plr หรือไฟล์สำรอง","File size is outside the supported range (32 bytes–32 MB).":"ขนาดไฟล์ไม่อยู่ในช่วงที่รองรับ (32 bytes–32 MB)","Reading and validating the player file locally…":"กำลังอ่านและตรวจสอบโครงสร้างไฟล์ภายในเครื่อง…","Creating a copy and validating the encrypted output…":"กำลังสร้างไฟล์สำเนาและตรวจสอบข้อมูลหลังเข้ารหัส…","File loaded successfully":"อ่านไฟล์สำเร็จ","Export failed":"ส่งออกไม่สำเร็จ","An error occurred while reading the file":"เกิดข้อผิดพลาดระหว่างอ่านไฟล์","An error occurred while exporting":"เกิดข้อผิดพลาดขณะส่งออก","Could not load item database data/items.json":"โหลดฐานข้อมูล data/items.json ไม่สำเร็จ","Clear slot":"ล้างช่อง","Inventory":"กระเป๋า","Equipment":"อุปกรณ์","Storage":"คลังเก็บ","Buffs":"บัฟ","Spawn points":"จุดเกิด","Open .plr":"เปิด .plr","Export .plr":"ส่งออก .plr","Settings":"ตั้งค่า","Classic":"คลาสสิก","Mediumcore":"ปานกลาง","Hardcore":"ฮาร์ดคอร์","Journey":"Journey","None":"ไม่มี","Male Default":"ชาย ค่าเริ่มต้น","Male Sticker":"ชาย สติกเกอร์","Male Gangster":"ชาย แก๊งสเตอร์","Male Coat":"ชาย เสื้อคลุม","Female Default":"หญิง ค่าเริ่มต้น","Female Sticker":"หญิง สติกเกอร์","Female Gangster":"หญิง แก๊งสเตอร์","Female Coat":"หญิง เสื้อคลุม","Dress":"ชุดเดรส","Female Dress":"ชุดเดรสหญิง","LIVE CHARACTER":"ตัวละครแบบเรียลไทม์","Character file":"ไฟล์ตัวละคร","File Safety":"ความปลอดภัยไฟล์","58 slots":"58 ช่อง","20 slots":"20 ช่อง","5 slots":"5 ช่อง","Slot ":"ช่อง ","Item ID: ":"รหัสไอเทม: ","Prefix: ":"Prefix:","Web Settings":"การตั้งค่าเว็บ","Language":"ภาษา","Theme":"ธีม","Light":"สว่าง","Dark":"มืด","Thai":"ไทย","English":"อังกฤษ"
});

Object.assign(WEB_TEXT,{
 "รุ่นนี้เปิดแก้ไขข้อมูลพื้นฐาน ค่าสถานะ สี และทรงผม ส่วน progress อื่นแสดงแบบอ่านอย่างเดียว":"This version allows editing basic information, stats, colors and hair. Other progression data is read-only.",
 "เลือกช่องเพื่อแก้ไขหรือล้างไอเทมในคลัง":"Select a slot to edit or clear a stored item.",
 "ช่องเก็บของหลัก":"Main inventory","50 หลัก / 4 เหรียญ / 4 กระสุน":"50 main / 4 coins / 4 ammo","ช่องเก็บของ":"Inventory slots","ชุดเกราะ / ชุดแฟชั่น":"Armor / Vanity","ชุดแฟชั่น":"Vanity","สีย้อมเบ็ดเตล็ด":"Misc dyes","ค่าว่าง":"Empty","ทรงผม (0–228)":"Hair style (0–228)","พลังชีวิต":"Health","พลังชีวิตสูงสุด":"Max Health","มานา":"Mana","มานาสูงสุด":"Max Mana","แดง":"Red","เขียว":"Green","น้ำเงิน":"Blue","เหลือง":"Yellow","ชมพู":"Pink","ไม่มี":"None","ว่าง":"Empty","ช่อง":"Slot","จุด":"points"
});
Object.assign(WEB_TEXT_TH,{
 "Hair style (0–228)":"ทรงผม (0–228)","Health":"พลังชีวิต","Max Health":"พลังชีวิตสูงสุด","Mana":"มานา","Max Mana":"มานาสูงสุด","Red":"แดง","Green":"เขียว","Blue":"น้ำเงิน","Yellow":"เหลือง","Pink":"ชมพู","None":"ไม่มี","Main inventory":"ช่องเก็บของหลัก","50 main / 4 coins / 4 ammo":"50 หลัก / 4 เหรียญ / 4 กระสุน","Armor / Vanity":"ชุดเกราะ / ชุดแฟชั่น","Armor / accessories":"ชุดเกราะ / เครื่องประดับ","Vanity":"ชุดแฟชั่น","Misc dyes":"สีย้อมเบ็ดเตล็ด","Empty":"ว่าง","Choose a slot to edit or clear an item in storage.":"เลือกช่องเพื่อแก้ไขหรือล้างไอเทมในคลัง","This version allows editing basic information, stats, colors and hair. Other progression data is read-only.":"รุ่นนี้เปิดแก้ไขข้อมูลพื้นฐาน ค่าสถานะ สี และทรงผม ส่วน progress อื่นแสดงแบบอ่านอย่างเดียว","Character information":"ข้อมูลตัวละคร"
});

Object.assign(WEB_TEXT,{"โหมด Journey":"Journey","44 ช่อง":"44 slots","เลือกช่องเพื่อแก้ไขหรือล้างไอเทมในคลัง":"Select a slot to edit or clear a stored item.","ยังไม่เชื่อม Backend · เปิดผ่าน TFA Terra-Edit.exe":"Backend unavailable · Open TFA Terra-Edit.exe","กรุณาเปิดแอปผ่าน TFA Terra-Edit.exe หรือ Start Terra-Edit.bat ไม่สามารถใช้ index.html โดยตรงเพื่อแก้ไขไฟล์ได้":"Open TFA Terra-Edit.exe or Start Terra-Edit.bat. index.html cannot be used directly for editing."});
Object.assign(WEB_TEXT_TH,{"Journey":"โหมด Journey","44 slots":"44 ช่อง","Local editor · Ready":"TFA Terra-Edit · พร้อมใช้งาน","Export .plr":"ส่งออก .plr","Change file":"เปลี่ยนไฟล์","Zoom out":"ย่อ","Zoom in":"ขยาย","Player Preview":"ตัวอย่างตัวละคร","Backend unavailable · Open TFA Terra-Edit.exe":"ยังไม่เชื่อม Backend · เปิดผ่าน TFA Terra-Edit.exe","Open TFA Terra-Edit.exe or Start Terra-Edit.bat. index.html cannot be used directly for editing.":"กรุณาเปิดแอปผ่าน TFA Terra-Edit.exe หรือ Start Terra-Edit.bat ไม่สามารถใช้ index.html โดยตรงเพื่อแก้ไขไฟล์ได้"});
Object.assign(WEB_TEXT,{"เปิดดูของสวมใส่":"Show equipment","ซ่อนของสวมใส่":"Hide equipment"});
Object.assign(WEB_TEXT_TH,{"Show equipment":"เปิดดูของสวมใส่","Hide equipment":"ซ่อนของสวมใส่"});

Object.assign(WEB_TEXT,{"ไม่มีไฟล์":"No file","Local editor":"Local editor","Local backend":"Local backend","รหัสไฟล์ผู้เล่น":"Player file","ตรวจสอบไฟล์":"Validate file","ตัวอย่างตัวละคร Terraria":"Terraria character preview"});
Object.assign(WEB_TEXT_TH,{"No file":"ไม่มีไฟล์","Local editor":"โปรแกรมแก้ไขภายในเครื่อง","Local backend":"แบ็กเอนด์ภายในเครื่อง","Terraria character preview":"ตัวอย่างตัวละคร Terraria","Character Preview":"ตัวอย่างตัวละคร","Player Preview":"ตัวอย่างตัวละคร"});

Object.assign(WEB_TEXT,{"CHARACTER PREVIEW":"CHARACTER PREVIEW","LIVE":"LIVE","PLAYER PROFILE":"PLAYER PROFILE","EDITABLE STATS":"EDITABLE STATS","PLAYER CUSTOMIZATION":"PLAYER CUSTOMIZATION","LIVE PREVIEW":"LIVE PREVIEW","READ ONLY":"READ ONLY","Appearance":"Appearance","Health & Mana":"Health & Mana"});
Object.assign(WEB_TEXT,{"Gold Hearts":"Gold Hearts","Max Gold Hearts":"Max Gold Hearts"});Object.assign(WEB_TEXT_TH,{"Gold Hearts":"\u0e2b\u0e31\u0e27\u0e43\u0e08\u0e17\u0e2d\u0e07\u0e04\u0e33","Max Gold Hearts":"\u0e2b\u0e31\u0e27\u0e43\u0e08\u0e17\u0e2d\u0e07\u0e04\u0e33\u0e2a\u0e39\u0e07\u0e2a\u0e38\u0e14"});
Object.assign(WEB_TEXT_TH,{"CHARACTER PREVIEW":"ตัวอย่างตัวละคร","LIVE":"สด","PLAYER PROFILE":"โปรไฟล์ผู้เล่น","EDITABLE STATS":"ค่าสถานะที่แก้ไขได้","PLAYER CUSTOMIZATION":"ปรับแต่งตัวละคร","LIVE PREVIEW":"พรีวิวเรียลไทม์","READ ONLY":"อ่านอย่างเดียว","Appearance":"รูปลักษณ์","Health & Mana":"พลังชีวิตและมานา","Player name":"ชื่อผู้เล่น","Character preview":"ตัวอย่างตัวละคร","Terraria Player":"ตัวละคร Terraria","Hair style gallery":"แกลเลอรีทรงผม","No hair":"ไม่มีผม","229 STYLES":"229 แบบ","Skin variant gallery":"แกลเลอรีรูปแบบตัวละคร","10 STYLES":"10 รูปแบบ"});
Object.assign(WEB_TEXT_TH,{"No Hair Dye":"ไม่ใช้สีย้อมผม","Life Hair Dye":"สีย้อมผมพลังชีวิต","Mana Hair Dye":"สีย้อมผมมานา","Depth Hair Dye":"สีย้อมผมความลึก","Money Hair Dye":"สีย้อมผมเงิน","Time Hair Dye":"สีย้อมผมเวลา","Team Hair Dye":"สีย้อมผมทีม","Biome Hair Dye":"สีย้อมผมไบโอม","Party Hair Dye":"สีย้อมผมปาร์ตี้","Rainbow Hair Dye":"สีย้อมผมสายรุ้ง","Speed Hair Dye":"สีย้อมผมความเร็ว","Martian Hair Dye":"สีย้อมผมมาร์เชียน","Twilight Hair Dye":"สีย้อมผมทไวไลต์","Unsupported shader ID":"ไม่รองรับ Shader ID","World-based effects use simulated preview conditions.":"เอฟเฟกต์ที่อิงโลกใช้เงื่อนไขจำลองใน Preview","Hair Dye Gallery":"แกลเลอรีสีย้อมผม","12 DYES":"สีย้อม 12 แบบ"});
Object.assign(WEB_TEXT,{"Voice Settings":"Voice Settings","PLAYER VOICE":"PLAYER VOICE","Voice variant":"Voice variant","Choose character voice":"Choose character voice","Default":"Default","Male":"Male","Female":"Female","Neutral":"Neutral","Voice pitch":"Voice pitch","Voice settings are applied in Terraria after exporting the player file.":"Voice settings are applied in Terraria after exporting the player file."});
Object.assign(WEB_TEXT_TH,{"Voice Settings":"ตั้งค่าเสียงตัวละคร","PLAYER VOICE":"เสียงตัวละคร","Voice variant":"รูปแบบเสียง","Choose character voice":"เลือกรูปแบบเสียงตัวละคร","Default":"ค่าเริ่มต้น","Male":"เสียงผู้ชาย","Female":"เสียงผู้หญิง","Neutral":"เสียงกลาง","Voice pitch":"ระดับเสียงสูง–ต่ำ","Voice settings are applied in Terraria after exporting the player file.":"การตั้งค่าเสียงจะมีผลใน Terraria หลังส่งออกไฟล์ตัวละคร"});
Object.assign(WEB_TEXT,{
 "เสกของ":"Item Spawner",
 "Search and select an item":"Search and select an item",
 "ประเภทของไอเทม":"Item category",
 "item ที่เลือก":"Selected item",
 "จำนวน item ที่จะเสก":"Spawn quantity",
 "ยังไม่ได้เลือก item":"No item selected",
 "เลือก item แล้ว":"Item selected",
 "เลือก item จากรายการก่อน":"Choose an item from the list first",
 "ช่องเก็บของ":"Inventory",
 "All items":"All items",
 "อาวุธและเครื่องมือ":"Weapons & tools",
 "เกราะ":"Armor",
 "เครื่องประดับ":"Accessories",
 "อาหาร":"Food",
 "สัตว์เล็ก":"Critters",
 "พาหนะ":"Mounts",
 "ว่าว":"Kites",
 "อื่น ๆ":"Other",
 "เหรียญ":"Coins",
 "กระสุน":"Ammo",
 "Favorite item":"Favorite item",
 "Prefix ID":"Prefix ID",
 "Search item name or Item ID…":"Search item name or Item ID…",
 "Spawn selected item":"Spawn selected item",
 "Delete item from selected slot":"Delete item from selected slot",
 "Decrease item count":"Decrease item count"
});
Object.assign(WEB_TEXT_TH,{
 "Item Spawner":"เสกของ",
 "Search and select an item":"ค้นหาและเลือกไอเทม",
 "Item category":"ประเภทของไอเทม",
 "Selected item":"ไอเทมที่เลือก",
 "Spawn quantity":"จำนวนไอเทมที่จะเสก",
 "No item selected":"ยังไม่ได้เลือกไอเทม",
 "Item selected":"เลือกไอเทมแล้ว",
 "Choose an item from the list first":"เลือกไอเทมจากรายการก่อน",
 "Inventory":"ช่องเก็บของ",
 "All items":"ทั้งหมด",
 "Weapons & tools":"อาวุธและเครื่องมือ",
 "Armor":"ชุดเกราะ",
 "Accessories":"เครื่องประดับ",
 "Food":"อาหาร",
 "Critters":"สัตว์เล็ก",
 "Mounts":"พาหนะ",
 "Kites":"ว่าว",
 "Other":"อื่น ๆ",
 "Coin":"เหรียญ",
 "Coins":"เหรียญ",
 "Ammo":"กระสุน",
 "Favorite item":"ไอเทมโปรด",
 "Prefix ID":"รหัส Prefix",
 "Search item name or Item ID…":"ค้นหาชื่อไอเทมหรือ Item ID…",
 "Spawn selected item":"เสกไอเทมที่เลือก",
 "Delete item from selected slot":"ลบไอเทมจากช่องที่เลือก",
 "Decrease item count":"ลดจำนวนไอเทม"
});Object.assign(WEB_TEXT_TH,{
 "Inventory":"ช่องเก็บของ",
 "item ที่เลือก":"ไอเทมที่เลือก",
 "จำนวน item ที่จะเสก":"จำนวนไอเทมที่จะเสก",
 "ยังไม่ได้เลือก item":"ยังไม่ได้เลือกไอเทม",
 "เลือก item แล้ว":"เลือกไอเทมแล้ว",
 "เลือก item จากรายการก่อน":"เลือกไอเทมจากรายการก่อน",
 "50 main · 4 Coin · 4 Ammo":"50 ช่องหลัก · 4 เหรียญ · 4 กระสุน"
});Object.assign(WEB_TEXT,{"มีการแก้ไขที่ยังไม่บันทึก":"Unsaved changes","Save เลือกตำแหน่งบันทึก · Export สร้างไฟล์สำเนาใหม่":"Save chooses where to write · Export creates a separate copy","ไฟล์ต้นฉบับจะไม่ถูกแก้ไขอัตโนมัติ · Save เขียนไปยังไฟล์ที่เลือก · Export สร้างสำเนาใหม่และตรวจสอบหลังเข้ารหัส":"The original is not changed automatically · Save writes to the selected file · Export creates a validated copy","กำลังเตรียมไฟล์สำหรับบันทึกและตรวจสอบข้อมูลหลังเข้ารหัส…":"Preparing and validating the player file for saving…","บันทึกไม่สำเร็จ":"Save failed"});Object.assign(WEB_TEXT_TH,{"Unsaved changes":"มีการแก้ไขที่ยังไม่บันทึก","Save chooses where to write · Export creates a separate copy":"Save เลือกตำแหน่งบันทึก · Export สร้างไฟล์สำเนาใหม่","The original is not changed automatically · Save writes to the selected file · Export creates a validated copy":"ไฟล์ต้นฉบับจะไม่ถูกแก้ไขอัตโนมัติ · Save เขียนไปยังไฟล์ที่เลือก · Export สร้างสำเนาใหม่และตรวจสอบหลังเข้ารหัส","Preparing and validating the player file for saving…":"กำลังเตรียมไฟล์สำหรับบันทึกและตรวจสอบข้อมูลหลังเข้ารหัส…","Save failed":"บันทึกไม่สำเร็จ"});Object.assign(WEB_TEXT,{"กำลังบันทึกทับไฟล์ต้นฉบับและตรวจสอบข้อมูล…":"Overwriting the original file and validating it…","บันทึกทับไฟล์ต้นฉบับแล้ว: ":"Saved over original file: ","เปิดไฟล์ผ่าน Open .plr อีกครั้ง เพื่ออนุญาตให้ Save เขียนทับไฟล์ต้นฉบับได้":"Reopen the file with Open .plr to allow Save to overwrite the original file.","กำลังสร้างไฟล์สำเนาในโฟลเดอร์เดียวกับไฟล์ต้นฉบับ…":"Creating a copy in the same folder as the original file…","สร้างไฟล์สำเนาแล้ว: ":"Created copy: ","กำลังสร้างไฟล์สำเนาสำหรับดาวน์โหลด…":"Creating a copy for download…","เริ่มดาวน์โหลดไฟล์แล้ว: ":"Download started: ","บันทึกทับไฟล์ต้นฉบับไม่สำเร็จ":"Could not overwrite the original file","Save As ไม่สำเร็จ":"Save As failed","ดาวน์โหลดไม่สำเร็จ":"Download failed"});Object.assign(WEB_TEXT_TH,{"Overwriting the original file and validating it…":"กำลังบันทึกทับไฟล์ต้นฉบับและตรวจสอบข้อมูล…","Saved over original file: ":"บันทึกทับไฟล์ต้นฉบับแล้ว: ","Reopen the file with Open .plr to allow Save to overwrite the original file.":"เปิดไฟล์ผ่าน Open .plr อีกครั้ง เพื่ออนุญาตให้ Save เขียนทับไฟล์ต้นฉบับได้","Creating a copy in the same folder as the original file…":"กำลังสร้างไฟล์สำเนาในโฟลเดอร์เดียวกับไฟล์ต้นฉบับ…","Created copy: ":"สร้างไฟล์สำเนาแล้ว: ","Creating a copy for download…":"กำลังสร้างไฟล์สำเนาสำหรับดาวน์โหลด…","Download started: ":"เริ่มดาวน์โหลดไฟล์แล้ว: ","Could not overwrite the original file":"บันทึกทับไฟล์ต้นฉบับไม่สำเร็จ","Save As failed":"Save As ไม่สำเร็จ","Download failed":"ดาวน์โหลดไม่สำเร็จ"});Object.assign(WEB_TEXT,{"Save บันทึกทับไฟล์เดิม · Save As สำเนาในโฟลเดอร์เดิม · Download ลง Downloads":"Save overwrites the original · Save As creates a .edited.plr copy in the same folder · Download saves a copy to Downloads","Save เขียนทับไฟล์ต้นฉบับ · Save As สร้างสำเนา .edited.plr ในโฟลเดอร์เดิม · Download เก็บสำเนาใน Downloads":"Save overwrites the original file · Save As creates a .edited.plr copy in the same folder · Download saves a copy to Downloads"});Object.assign(WEB_TEXT_TH,{"Save overwrites the original · Save As creates a .edited.plr copy in the same folder · Download saves a copy to Downloads":"Save บันทึกทับไฟล์เดิม · Save As สำเนาในโฟลเดอร์เดิม · Download ลง Downloads","Save overwrites the original file · Save As creates a .edited.plr copy in the same folder · Download saves a copy to Downloads":"Save เขียนทับไฟล์ต้นฉบับ · Save As สร้างสำเนา .edited.plr ในโฟลเดอร์เดิม · Download เก็บสำเนาใน Downloads"});Object.assign(WEB_TEXT_TH,{"Save overwrites original · Save & Copy creates a unique .copy.plr in the same folder · Download saves .edited.plr to Downloads":"Save บันทึกทับไฟล์ต้นฉบับ · Save & Copy สร้างไฟล์ .copy.plr ชื่อไม่ซ้ำในโฟลเดอร์เดิม · Download ดาวน์โหลด .edited.plr ไปยัง Downloads","Save overwrites the original · Save & Copy creates a unique .copy.plr in the same folder · Download saves .edited.plr to Downloads":"Save บันทึกทับไฟล์ต้นฉบับ · Save & Copy สร้างไฟล์ .copy.plr ชื่อไม่ซ้ำในโฟลเดอร์เดิม · Download ดาวน์โหลด .edited.plr ไปยัง Downloads"});Object.assign(WEB_TEXT_TH,{"Save overwrites original · Save & Copy creates .copy.plr or the next numbered copy generation · Download saves .edited.plr to Downloads":"Save บันทึกทับไฟล์ต้นฉบับ · Save & Copy สร้าง .copy.plr หรือเลื่อนไปยังสำเนาลำดับถัดไป · Download ดาวน์โหลด .edited.plr ไปยัง Downloads","Save overwrites the original · Save & Copy creates .copy.plr or advances the numbered copy generation · Download saves .edited.plr to Downloads":"Save บันทึกทับไฟล์ต้นฉบับ · Save & Copy สร้าง .copy.plr หรือเลื่อนไปยังสำเนาลำดับถัดไป · Download ดาวน์โหลด .edited.plr ไปยัง Downloads"});function applyWebSettings(){
 document.documentElement.dataset.theme=WEB_SETTINGS.theme;
 document.documentElement.lang=WEB_SETTINGS.lang;
 const colorSchemeMeta=document.querySelector('meta[name="color-scheme"]');if(colorSchemeMeta)colorSchemeMeta.content=WEB_SETTINGS.theme==="light"?"light dark":"dark light";
 document.getElementById("webSettingsTitle").textContent=WEB_SETTINGS.lang==="en"?"Web Settings":"การตั้งค่าเว็บ";
 document.getElementById("settingsButtonLabel").textContent=WEB_SETTINGS.lang==="en"?"Settings":"ตั้งค่า";
 document.getElementById("languageLabel").textContent=WEB_SETTINGS.lang==="en"?"Language":"ภาษา";
 document.getElementById("themeLabel").textContent=WEB_SETTINGS.lang==="en"?"Theme":"ธีม";
 document.getElementById("openBtn").textContent=WEB_SETTINGS.lang==="en"?"Open .plr":"เปิด .plr";document.getElementById("fileActionsLabel").textContent="Export";document.getElementById("saveFileOption").textContent=WEB_SETTINGS.lang==="en"?"Save":"บันทึก";document.getElementById("saveCopyFileOption").textContent=WEB_SETTINGS.lang==="en"?"Save & Copy":"บันทึกและคัดลอก";document.getElementById("downloadFileOption").textContent=WEB_SETTINGS.lang==="en"?"Download":"ดาวน์โหลด";updateFileActionConfirmationText();document.getElementById("welcomeOpen").textContent=WEB_SETTINGS.lang==="en"?"Open player .plr file":"เปิดไฟล์ตัวละคร .plr";document.getElementById("pageTitle").textContent=WEB_SETTINGS.lang==="en"?(TABS[activeTab]?.[0]||"Character"):(TABS[activeTab]?.[0]||"ตัวละคร");document.getElementById("previewReset").textContent=WEB_SETTINGS.lang==="en"?"Reset":"รีเซ็ต";document.getElementById("reloadBtn").textContent=WEB_SETTINGS.lang==="en"?"Change file":"เปลี่ยนไฟล์";
 webLanguage.value=WEB_SETTINGS.lang;webTheme.value=WEB_SETTINGS.theme;
 if(player){const parts=playTimeParts(player.PlayTime);for(const [key,value] of Object.entries(parts)){const input=document.querySelector('[data-playtime-part="'+key+'"]');if(input){input.value=value;input.setCustomValidity("");}}}
 const map=WEB_SETTINGS.lang==="en"?WEB_TEXT:WEB_TEXT_TH;
 updateStatus();
 if(notice.dataset.rawMessage)notice.textContent=translateWebText(notice.dataset.rawMessage);
 updateEquipmentPreviewToggle();
 if(player&&activeTab==="inventory"){
  const query=document.getElementById("itemSearch")?.value||"";
  renderInventory();
  const search=document.getElementById("itemSearch");
  if(search)search.value=query;
  renderItemResults(query);
 }
 translateWebDOM();
 ensureAppSelectObserver();
 enhanceAllAppSelects();
}
function translateWebText(value){
 const text=String(value??"");
 const map=WEB_SETTINGS.lang==="en"?WEB_TEXT:WEB_TEXT_TH;
 if(Object.prototype.hasOwnProperty.call(map,text))return map[text];
 const inventoryCount=text.match(/^(\d+) items$/);
 if(inventoryCount)return WEB_SETTINGS.lang==="en"?text:inventoryCount[1]+" รายการ";
 const inventoryStatus=text.match(/^Inventory · Slot (\d+) · (?:เลือก item แล้ว|Item selected|เลือกไอเทมแล้ว|เลือก item จากรายการก่อน|Choose an item from the list first)$/);
 if(inventoryStatus){
  const selected=/เลือก item แล้ว|Item selected|เลือกไอเทมแล้ว/.test(text);
  return WEB_SETTINGS.lang==="en"
   ? "Inventory · Slot "+inventoryStatus[1]+" · "+(selected?"Item selected":"Choose an item from the list first")
   : "ช่องเก็บของ · ช่อง "+inventoryStatus[1]+" · "+(selected?"เลือกไอเทมแล้ว":"เลือกไอเทมจากรายการก่อน");
 }
 const inventoryTarget=text.match(/^Item ID: (\d+) · Target: Slot (\d+)$/);
 if(inventoryTarget)return WEB_SETTINGS.lang==="en"?text:"รหัสไอเทม: "+inventoryTarget[1]+" · ช่องปลายทาง: "+inventoryTarget[2];
 const inventoryMeta=text.match(/^50 main · 4 Coin · 4 Ammo$/);
 if(inventoryMeta)return WEB_SETTINGS.lang==="en"?text:"50 ช่องหลัก · 4 เหรียญ · 4 กระสุน"; const loaded=text.match(/^อ่านไฟล์สำเร็จ · เวอร์ชัน (.+) · ต้นฉบับยังไม่ถูกแก้ไข$/);
 if(loaded)return WEB_SETTINGS.lang==="en"?`File loaded successfully · Version ${loaded[1]} · Original file unchanged`:text;
 const itemLabel=text.match(/^Item ID: (.+) · Prefix: (.+)$/);
 if(itemLabel)return WEB_SETTINGS.lang==="en"?text:`รหัสไอเทม: ${itemLabel[1]} · Prefix: ${itemLabel[2]}`;
 const pageCounter=text.match(/^Page\s+(\d+)(?:\s*\/\s*(\d+))?$/i);
 if(pageCounter&&WEB_SETTINGS.lang==="th")return "หน้า "+pageCounter[1]+(pageCounter[2]?" / "+pageCounter[2]:"");
 const itemIdOnly=text.match(/^Item ID:\s*(\d+)$/i);
 if(itemIdOnly&&WEB_SETTINGS.lang==="th")return "รหัสไอเทม: "+itemIdOnly[1];
 const numberedSlot=text.match(/^Slot\s+(\d+)$/i);
 if(numberedSlot&&WEB_SETTINGS.lang==="th")return "ช่อง "+numberedSlot[1];
 const hairStyleNumber=text.match(/^Hair style\s+(\d+)$/i);
 if(hairStyleNumber&&WEB_SETTINGS.lang==="th")return "ทรงผม "+hairStyleNumber[1];
 const parenthesizedCount=text.match(/^\((\d+) slots\)$/);
 if(parenthesizedCount)return "("+parenthesizedCount[1]+" "+(WEB_SETTINGS.lang==="en"?"slots":"ช่อง")+")";
 const slotCount=text.match(/^(.+?) \((\d+) slots\)$/);
 if(slotCount)return `${translateWebText(slotCount[1])} (${slotCount[2]} ${WEB_SETTINGS.lang==="en"?"slots":"ช่อง"})`;
 const plainCount=text.match(/^(\d+) slots$/);
 if(plainCount)return `${plainCount[1]} ${WEB_SETTINGS.lang==="en"?"slots":"ช่อง"}`;
 const pointsCount=text.match(/^(\d+) points$/);
 if(pointsCount)return `${pointsCount[1]} ${WEB_SETTINGS.lang==="en"?"points":"จุด"}`;
 const slotLabel=text.match(/^(.+) · Slot (\d+)$/);
 if(slotLabel)return `${translateWebText(slotLabel[1])} · ${WEB_SETTINGS.lang==="en"?"Slot":"ช่อง"} ${slotLabel[2]}`;
 const playtimeLabel=text.match(/^(\d+) ชม\. (\d+) นาที$/);
 if(playtimeLabel&&WEB_SETTINGS.lang==="en")return `${playtimeLabel[1]} hr ${playtimeLabel[2]} min`;
 const exportDone=text.match(/^ส่งออกไฟล์สำเร็จ · ดาวน์โหลด (.+) แล้ว$/);
 if(exportDone)return WEB_SETTINGS.lang==="en"?`Export complete · Downloaded ${exportDone[1]}`:text;
 return text.split(/( · )/).map(part=>map[part]||part).join("");
}
const WEB_TEXT_NODE_STATES=new WeakMap();
const WEB_ATTR_STATES=new WeakMap();
function translateWebDOM(){
 const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
 let node;
 while((node=walker.nextNode())){
  const parent=node.parentElement;
  if(!parent||parent.closest(".notice,.filelabel"))continue;
  let state=WEB_TEXT_NODE_STATES.get(node);
  const current=node.nodeValue||"";
  let original;
  if(!state){original=current;}
  else if(current===state.translated){original=state.original;}
  else{original=current;}
  const leadingLength=original.length-original.trimStart().length;
  const content=original.trim();
  const trailingLength=original.length-leadingLength-content.length;
  const translated=original.slice(0,leadingLength)+translateWebText(content)+(trailingLength?original.slice(-trailingLength):"");
  WEB_TEXT_NODE_STATES.set(node,{original,translated});
  if(current!==translated)node.nodeValue=translated;
 }
 document.querySelectorAll("[placeholder],[title],[aria-label],[aria-description],[alt]").forEach(el=>{
  let states=WEB_ATTR_STATES.get(el);
  if(!states){states={};WEB_ATTR_STATES.set(el,states);}
  for(const attr of ["placeholder","title","aria-label","aria-description","alt"]){
   if(!el.hasAttribute(attr))continue;
   const current=el.getAttribute(attr);
   const state=states[attr];
   const original=state&&current===state.translated?state.original:current;
   const translated=translateWebText(original);
   states[attr]={original,translated};
   if(current!==translated)el.setAttribute(attr,translated);
  }
 });
 if(notice.dataset.rawMessage){
  const translatedNotice=translateWebText(notice.dataset.rawMessage);
  if(notice.textContent!==translatedNotice)notice.textContent=translatedNotice;
 }
}
let WEB_TRANSLATION_OBSERVER=null;
function observeWebTranslations(){
 if(WEB_TRANSLATION_OBSERVER)WEB_TRANSLATION_OBSERVER.disconnect();
 WEB_TRANSLATION_OBSERVER=new MutationObserver(records=>{
  if(records.some(record=>record.type==="childList"||record.type==="characterData"))translateWebDOM();
 });
 WEB_TRANSLATION_OBSERVER.observe(document.body,{childList:true,subtree:true,characterData:true});
}
webSettingsBtn.addEventListener("click",()=>{const open=webSettingsMenu.classList.contains("hidden");webSettingsMenu.classList.toggle("hidden",!open);webSettingsBtn.setAttribute("aria-expanded",String(open));});
document.addEventListener("click",e=>{if(!e.target.closest(".web-settings-wrap")){webSettingsMenu.classList.add("hidden");webSettingsBtn.setAttribute("aria-expanded","false");}});
webLanguage.addEventListener("change",()=>{WEB_SETTINGS.lang=webLanguage.value;localStorage.setItem("terraEdit.lang",WEB_SETTINGS.lang);applyWebSettings();});
webTheme.addEventListener("change",()=>{WEB_SETTINGS.theme=webTheme.value;localStorage.setItem("terraEdit.theme",WEB_SETTINGS.theme);applyWebSettings();});
applyWebSettings();
observeWebTranslations();
Object.assign(WEB_TEXT,{"Browser Edition · Go WebAssembly":"Browser Edition · Go WebAssembly","ไฟล์จะถูกประมวลผลภายในเบราว์เซอร์ของคุณ":"Your file is processed locally in this browser","Loading in-browser editor…":"Loading in-browser editor…","Go WebAssembly ready · Files stay on this device":"Go WebAssembly ready · Files stay on this device","WebAssembly failed to load":"WebAssembly failed to load"});
Object.assign(WEB_TEXT_TH,{"Your file is processed locally in this browser":"ไฟล์ของคุณจะถูกประมวลผลภายในเบราว์เซอร์นี้","Browser Edition · Go WebAssembly":"เว็บแอป · Go WebAssembly","Loading in-browser editor…":"กำลังโหลดตัวแก้ไขในเบราว์เซอร์…","Go WebAssembly ready · Files stay on this device":"Go WebAssembly พร้อมใช้งาน · ไฟล์อยู่ภายในอุปกรณ์นี้","WebAssembly failed to load":"โหลด WebAssembly ไม่สำเร็จ"});
const terrariaAssetsInput=document.getElementById("terrariaAssetsInput");
const terrariaAssetsButton=document.getElementById("loadTerrariaAssetsBtn");
const terrariaAssetsStatus=document.getElementById("terrariaAssetsStatus");
function setTerrariaAssetsStatus(en,th){if(terrariaAssetsStatus)terrariaAssetsStatus.textContent=WEB_SETTINGS.lang==="th"?th:en;}
function applyTerrariaAssetsLabels(){
 const thai=WEB_SETTINGS.lang==="th";
 document.getElementById("terrariaAssetsLabel").textContent=thai?"รูปภาพ Terraria ในเครื่อง":"Terraria textures";
 terrariaAssetsButton.textContent=thai?"เลือกโฟลเดอร์ Texture":"Load local textures";
 if(TERRARIA_LOCAL_ASSETS.size)setTerrariaAssetsStatus(TERRARIA_LOCAL_ASSETS.size.toLocaleString()+" local texture files ready. Stored on this device.","โหลดรูปภาพแล้ว "+TERRARIA_LOCAL_ASSETS.size.toLocaleString()+" ไฟล์ และเก็บไว้ในเบราว์เซอร์เครื่องนี้");
 else if(window.TFA_STATIC_TERRARIA_ASSETS===true)setTerrariaAssetsStatus("Original Terraria game textures are loaded directly from the local project files.","โหลดรูปภาพต้นฉบับจากเกม Terraria จากไฟล์ในโปรเจกต์แล้ว");
  else setTerrariaAssetsStatus("Images stay on this device. Nothing is uploaded.","รูปภาพอยู่ในเครื่องนี้เท่านั้น ไม่มีการอัปโหลด");
}
function openTerrariaAssetDB(){
 return new Promise((resolve,reject)=>{
  if(!window.indexedDB){reject(new Error("IndexedDB unavailable"));return;}
  const req=indexedDB.open("tfa-terra-edit-local-assets",1);
  req.onupgradeneeded=()=>req.result.createObjectStore("textures",{keyPath:"path"});
  req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
 });
}
async function saveTerrariaAssetFiles(entries){
 const db=await openTerrariaAssetDB();
 await new Promise((resolve,reject)=>{
  const tx=db.transaction("textures","readwrite"),store=tx.objectStore("textures");store.clear();
  entries.forEach(entry=>store.put({path:entry.path,file:entry.file}));
  tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error("Asset cache write aborted"));
 });
 db.close();
}
async function restoreTerrariaAssets(){
 try{
  const db=await openTerrariaAssetDB();
  const rows=await new Promise((resolve,reject)=>{
   const req=db.transaction("textures","readonly").objectStore("textures").getAll();
   req.onsuccess=()=>resolve(req.result||[]);req.onerror=()=>reject(req.error);
  });
  db.close();rows.forEach(row=>{if(row.file)TERRARIA_LOCAL_ASSETS.set(row.path,row.file);});
  if(TERRARIA_LOCAL_ASSETS.size){textureCache.clear();bindTerrariaImages(document);applyTerrariaAssetsLabels();if(player){render();drawPreview();}}
 }catch(error){console.warn("Local Terraria texture cache unavailable",error);}
}terrariaAssetsButton.addEventListener("click",()=>terrariaAssetsInput.click());
terrariaAssetsInput.addEventListener("change",async()=>{
 const entries=Array.from(terrariaAssetsInput.files||[]).map(file=>({path:terrariaAssetKeyFromFile(file),file})).filter(entry=>entry.path&&/\.(png|gif|svg|webp)$/i.test(entry.file.name));
 const itemCount=entries.filter(entry=>entry.path.startsWith("items/item_")).length;
 if(itemCount<1){setTerrariaAssetsStatus("Choose the Terraria folder containing Items/Item_*.png.","กรุณาเลือกโฟลเดอร์ terraria ที่มี Items/Item_*.png");terrariaAssetsInput.value="";return;}
 TERRARIA_LOCAL_OBJECT_URLS.forEach(url=>URL.revokeObjectURL(url));TERRARIA_LOCAL_OBJECT_URLS.clear();TERRARIA_LOCAL_ASSETS.clear();
 entries.forEach(entry=>TERRARIA_LOCAL_ASSETS.set(entry.path,entry.file));textureCache.clear();
 bindTerrariaImages(document);if(player){render();drawPreview();}
 setTerrariaAssetsStatus("Loaded "+entries.length.toLocaleString()+" local texture files. Saving on this device…","โหลดรูปภาพ "+entries.length.toLocaleString()+" ไฟล์ กำลังบันทึกไว้ในเครื่อง…");
 try{await saveTerrariaAssetFiles(entries);setTerrariaAssetsStatus("Loaded and saved "+entries.length.toLocaleString()+" local texture files.","โหลดและบันทึกรูปภาพ "+entries.length.toLocaleString()+" ไฟล์แล้ว");}
 catch(error){console.warn("Could not persist local Terraria textures",error);setTerrariaAssetsStatus("Loaded for this session; browser storage could not save the pack.","โหลดรูปภาพสำหรับเซสชันนี้แล้ว แต่เบราว์เซอร์บันทึกถาวรไม่ได้");}
 terrariaAssetsInput.value="";
});
webLanguage.addEventListener("change",applyTerrariaAssetsLabels);
applyTerrariaAssetsLabels();
restoreTerrariaAssets();loadItems();initializeWASM();setZoom(1);updateStatus();
Object.assign(WEB_TEXT_TH,{"Extra accessory slot":"\u0e0a\u0e48\u0e2d\u0e07\u0e40\u0e2a\u0e23\u0e34\u0e21","Biome torches":"\u0e04\u0e1a\u0e40\u0e1e\u0e25\u0e34\u0e07\u0e44\u0e1a\u0e42\u0e2d\u0e21","PVE deaths":"\u0e08\u0e33\u0e19\u0e27\u0e19\u0e04\u0e23\u0e31\u0e49\u0e07\u0e17\u0e35\u0e48\u0e15\u0e32\u0e22\u0e08\u0e32\u0e01 PvE"});

Object.assign(WEB_TEXT_TH,{"Skin variant":"รูปแบบตัวละคร","Hair style":"ทรงผม","Hair Dye":"สีย้อมผม","Profile":"โปรไฟล์","Progress":"ความคืบหน้า","Stats":"ค่าสถานะ"});

Object.assign(WEB_TEXT_TH,{"Skin variant":"รูปแบบตัวละคร","Hair style":"ทรงผม","Hair Dye":"สีย้อมผม","Appearance":"การแต่งตัว"});

// FCG language consistency: normalize mixed Thai-English Item Spawner labels.
Object.assign(WEB_TEXT,{
 "\u0e08\u0e33\u0e19\u0e27\u0e19\u0e44\u0e2d\u0e40\u0e17\u0e21\u0e17\u0e35\u0e48\u0e08\u0e30\u0e40\u0e2a\u0e01":"Spawn quantity",
 "\u0e22\u0e31\u0e07\u0e44\u0e21\u0e48\u0e44\u0e14\u0e49\u0e40\u0e25\u0e37\u0e2d\u0e01\u0e44\u0e2d\u0e40\u0e17\u0e21":"No item selected"
});
Object.assign(WEB_TEXT_TH,{
 "\u0e08\u0e33\u0e19\u0e27\u0e19\u0e44\u0e2d\u0e40\u0e17\u0e21\u0e17\u0e35\u0e48\u0e08\u0e30\u0e40\u0e2a\u0e01":"\u0e08\u0e33\u0e19\u0e27\u0e19\u0e44\u0e2d\u0e40\u0e17\u0e21\u0e17\u0e35\u0e48\u0e08\u0e30\u0e40\u0e2a\u0e01",
 "\u0e22\u0e31\u0e07\u0e44\u0e21\u0e48\u0e44\u0e14\u0e49\u0e40\u0e25\u0e37\u0e2d\u0e01\u0e44\u0e2d\u0e40\u0e17\u0e21":"\u0e22\u0e31\u0e07\u0e44\u0e21\u0e48\u0e44\u0e14\u0e49\u0e40\u0e25\u0e37\u0e2d\u0e01\u0e44\u0e2d\u0e40\u0e17\u0e21",
 "Item category":"\u0e1b\u0e23\u0e30\u0e40\u0e20\u0e17\u0e02\u0e2d\u0e07\u0e44\u0e2d\u0e40\u0e17\u0e21",
 "Search item name or Item ID\u2026":"\u0e04\u0e49\u0e19\u0e2b\u0e32\u0e0a\u0e37\u0e48\u0e2d\u0e44\u0e2d\u0e40\u0e17\u0e21\u0e2b\u0e23\u0e37\u0e2d Item ID\u2026"
});
applyWebSettings();

// Equipment language coverage: keep the new Equipment workspace fully bilingual.
Object.assign(WEB_TEXT,{
 "Armor":"Armor","Accessories":"Accessories","Vanity":"Vanity","Vanity accessories":"Vanity accessories",
 "Armor dyes":"Armor dyes","Accessory dyes":"Accessory dyes","Armor · Vanity · Dyes · Misc equipment":"Armor · Vanity · Dyes · Misc equipment",
 "Item in Equipment":"Item in Equipment","No slot selected":"No slot selected","Choose an Equipment slot":"Choose an Equipment slot",
 "Item selected · click an empty Equipment slot":"Item selected · click an empty Equipment slot",
 "Slot occupied · choose an empty slot":"Slot occupied · choose an empty slot",
 "Editing the item in this slot":"Editing the item in this slot",
 "Ready to equip · click this slot or +":"Ready to equip · click this slot or +",
 "Select an item from Item Spawner":"Select an item from Item Spawner",
 "Click an empty Equipment slot to add this item":"Click an empty Equipment slot to add this item",
 "Choose an item first, then click an empty Equipment slot":"Choose an item first, then click an empty Equipment slot",
 "This slot already contains an item. Choose an empty slot instead.":"This slot already contains an item. Choose an empty slot instead.",
 "Equip selected item":"Equip selected item","Clear equipment slot":"Clear equipment slot"
});
Object.assign(WEB_TEXT_TH,{
 "Equipment":"อุปกรณ์","Armor, accessories and equipment":"ชุดเกราะ เครื่องประดับ และอุปกรณ์เสริม",
 "Armor / Vanity":"ชุดเกราะ / ชุดแฟชั่น","Armor":"ชุดเกราะ","Accessories":"เครื่องประดับ",
 "Vanity":"ชุดแฟชั่น","Vanity accessories":"เครื่องประดับแฟชั่น",
 "Armor dyes":"สีย้อมชุดเกราะ","Accessory dyes":"สีย้อมเครื่องประดับ",
 "Equipment dyes":"สีย้อมอุปกรณ์","Misc equipment":"อุปกรณ์เบ็ดเตล็ด","Misc dyes":"สีย้อมอุปกรณ์อื่น ๆ",
 "Armor · Vanity · Dyes · Misc equipment":"ชุดเกราะ · ชุดแฟชั่น · สีย้อม · อุปกรณ์เบ็ดเตล็ด",
 "Item in Equipment":"ไอเทมในช่องอุปกรณ์","Selected item":"ไอเทมที่เลือก","No slot selected":"ยังไม่ได้เลือกช่อง",
 "Choose an Equipment slot":"เลือกช่องอุปกรณ์",
 "Item selected · click an empty Equipment slot":"เลือกไอเทมแล้ว · คลิกช่องอุปกรณ์ที่ว่าง",
 "Slot occupied · choose an empty slot":"ช่องนี้มีไอเทมแล้ว · โปรดเลือกช่องว่าง",
 "Editing the item in this slot":"กำลังแก้ไขไอเทมในช่องนี้",
 "Ready to equip · click this slot or +":"พร้อมสวมใส่ · คลิกช่องนี้หรือ +",
 "Select an item from Item Spawner":"เลือกไอเทมจากตัวเลือกไอเทม",
 "Click an empty Equipment slot to add this item":"คลิกช่องอุปกรณ์ที่ว่างเพื่อใส่ไอเทมนี้",
 "Choose an item first, then click an empty Equipment slot":"เลือกไอเทมก่อน แล้วคลิกช่องอุปกรณ์ที่ว่าง",
 "This slot already contains an item. Choose an empty slot instead.":"ช่องนี้มีไอเทมอยู่แล้ว โปรดเลือกช่องว่าง",
 "Equip selected item":"สวมใส่ไอเทมที่เลือก","Clear equipment slot":"ล้างช่องอุปกรณ์"
});
applyWebSettings();




// Global language coverage: finish labels, feedback and category names across every page.
Object.assign(WEB_TEXT,{
 "โอกาสคริติคอล":"Critical chance",
 "ค่าใช้มานา":"Mana cost",
 "มานาสูงสุด":"Maximum mana",
 "เจาะเกราะ":"Armor penetration",
 "ยังไม่ได้เลือก Prefix":"No modifier selected",
 "เลือกช่องเพื่อแก้ไข Prefix":"Select a slot to edit Prefix",
 "เลือก Prefix ให้ไอเทมนี้":"Choose a Prefix for this item",
 "ส่งออก .plr *":"Export .plr *",
 "ไม่มีทรงผม":"No hair",
 "ไม่สามารถแสดงภาพรูปแบบตัวละครได้":"Skin variant thumbnail render failed",
 "ไม่สามารถเล่นเสียงตัวอย่างได้":"Voice preview playback was blocked",
 "ตัวอย่างตัวละคร":"Character preview",
 "ซูมตัวอย่างตัวละคร":"Character preview zoom",
 "ส่วนต่าง ๆ ของโปรไฟล์ตัวละคร":"Player profile sections",
 "เวลาเล่น":"Play Time",
 "ทรงผม":"Hair styles",
 "อาวุธเรียกมินเนียน":"Minion summon weapons",
 "เกราะ: ศีรษะ":"Armor: head",
 "เกราะ: ลำตัว":"Armor: body",
 "เกราะ: ขา":"Armor: legs",
 "ชุดแฟชั่นและเครื่องแต่งกาย":"Vanity & costumes",
 "เครื่องประดับป้องกันและต้านทานสถานะ":"Defense & immunity accessories",
 "สัตว์เล็กและสัตว์ป่า":"Critters & wildlife",
 "ฟื้นฟูมานา":"Mana recovery",
 "ยาบัฟและยาสำหรับต่อสู้":"Buff & combat potions",
 "สีย้อมผม":"Hair dyes",
 "เหรียญและเงินตรา":"Coins & currency",
 "ชุดเกราะทอง":"Gold armor set",
 "วัสดุทอง":"Gold material set",
 "วัสดุและทรัพยากร":"Materials & resources",
 "ชุดเกราะ":"Armor sets",
 "เลือกไอเทมแล้ว · คลิกช่องว่างเพื่อใส่":"Item selected · click an empty slot to add",
 "เลือกช่องเก็บของ":"Choose an Inventory slot",
 "พร้อมเพิ่มไอเทมลงในช่องว่างนี้":"Ready to add to this empty slot",
 "ไอเทมในช่องเก็บของ":"Item in Inventory",
 "ลบไอเทม":"Delete item",
 "เลือกช่อง":"Select a slot",
 "คลิกช่องเก็บของที่ว่างเพื่อเพิ่มไอเทมนี้":"Click an empty Inventory slot to add this item",
 "เลือกไอเทมก่อน แล้วคลิกช่องเก็บของที่ว่าง":"Choose an item first, then click an empty Inventory slot",
 "เลือกช่องคลังเก็บของ":"Choose a Storage slot",
 "คลิกช่องคลังเก็บของที่ว่างเพื่อเพิ่มไอเทมนี้":"Click an empty Storage slot to add this item",
 "เลือกไอเทมก่อน แล้วคลิกช่องคลังเก็บของที่ว่าง":"Choose an item first, then click an empty Storage slot",
 "จำนวนขั้นต่ำ":"Minimum stack",
 "จำนวนสูงสุด":"Maximum stack",
 "หน้า":"Page",
 "ไม่สามารถแสดงแอนิเมชันแกลเลอรีสีย้อมผมได้":"Hair dye gallery animation failed",
 "ไม่สามารถแสดงแอนิเมชันตัวอย่างสีย้อมผมได้":"Hair dye preview animation failed",
 "เปิดไฟล์ผู้เล่น .plr":"Open player .plr file",
 "เปิดไฟล์สำเร็จ":"File opened successfully",
 "เปิดไฟล์แล้ว · ไม่มีการแก้ไขค้าง":"File open · No pending edits",
 "สีผม":"Hair color",
 "สีผิว":"Skin color",
 "สีตา":"Eye color",
 "สีเสื้อ":"Shirt color",
 "สีกางเกง":"Pants color",
 "สีรองเท้า":"Shoe color",
 "บัฟและดีบัฟ":"Buff & Debuff",
 "ล้างประวัติ":"Clear history",
 "ไฟล์ผู้เล่น":"Player file",
 "เลือกช่องเพื่อแก้ไขหรือล้างไอเทมที่จัดเก็บ":"Select a slot to edit or clear a stored item.",
 "ค่า Prefix":"Prefix",
 "ไอเทมในอุปกรณ์":"Item in Equipment",
 "สีย้อมชุดเกราะ":"Armor dyes",
 "สีย้อมเครื่องประดับ":"Accessory dyes"
});
Object.assign(WEB_TEXT_TH,{
 "Critical chance":"โอกาสคริติคอล",
 "Mana cost":"ค่าใช้มานา",
 "Maximum mana":"มานาสูงสุด",
 "Armor penetration":"เจาะเกราะ",
 "No modifier selected":"ยังไม่ได้เลือก Prefix",
 "Select a slot to edit Prefix":"เลือกช่องเพื่อแก้ไข Prefix",
 "Choose a Prefix for this item":"เลือก Prefix ให้ไอเทมนี้",
 "Export .plr *":"ส่งออก .plr *",
 "No hair":"ไม่มีทรงผม",
 "Skin variant thumbnail render failed":"ไม่สามารถแสดงภาพรูปแบบตัวละครได้",
 "Voice preview playback was blocked":"ไม่สามารถเล่นเสียงตัวอย่างได้",
 "Character preview":"ตัวอย่างตัวละคร",
 "Character preview zoom":"ซูมตัวอย่างตัวละคร",
 "Player profile sections":"ส่วนต่าง ๆ ของโปรไฟล์ตัวละคร",
 "Play Time":"เวลาเล่น",
 "Hair styles":"ทรงผม",
 "Minion summon weapons":"อาวุธเรียกมินเนียน",
 "Armor: head":"เกราะ: ศีรษะ",
 "Armor: body":"เกราะ: ลำตัว",
 "Armor: legs":"เกราะ: ขา",
 "Vanity & costumes":"ชุดแฟชั่นและเครื่องแต่งกาย",
 "Defense & immunity accessories":"เครื่องประดับป้องกันและต้านทานสถานะ",
 "Critters & wildlife":"สัตว์เล็กและสัตว์ป่า",
 "Mana recovery":"ฟื้นฟูมานา",
 "Buff & combat potions":"ยาบัฟและยาสำหรับต่อสู้",
 "Hair dyes":"สีย้อมผม",
 "Coins & currency":"เหรียญและเงินตรา",
 "Gold armor set":"ชุดเกราะทอง",
 "Gold material set":"วัสดุทอง",
 "Materials & resources":"วัสดุและทรัพยากร",
 "Armor sets":"ชุดเกราะ",
 "Item selected · click an empty slot to add":"เลือกไอเทมแล้ว · คลิกช่องว่างเพื่อใส่",
 "Choose an Inventory slot":"เลือกช่องเก็บของ",
 "Ready to add to this empty slot":"พร้อมเพิ่มไอเทมลงในช่องว่างนี้",
 "Item in Inventory":"ไอเทมในช่องเก็บของ",
 "Delete item":"ลบไอเทม",
 "Select a slot":"เลือกช่อง",
 "Click an empty Inventory slot to add this item":"คลิกช่องเก็บของที่ว่างเพื่อเพิ่มไอเทมนี้",
 "Choose an item first, then click an empty Inventory slot":"เลือกไอเทมก่อน แล้วคลิกช่องเก็บของที่ว่าง",
 "Choose a Storage slot":"เลือกช่องคลังเก็บของ",
 "Click an empty Storage slot to add this item":"คลิกช่องคลังเก็บของที่ว่างเพื่อเพิ่มไอเทมนี้",
 "Choose an item first, then click an empty Storage slot":"เลือกไอเทมก่อน แล้วคลิกช่องคลังเก็บของที่ว่าง",
 "Minimum stack":"จำนวนขั้นต่ำ",
 "Maximum stack":"จำนวนสูงสุด",
 "Page":"หน้า",
 "Hair dye gallery animation failed":"ไม่สามารถแสดงแอนิเมชันแกลเลอรีสีย้อมผมได้",
 "Hair dye preview animation failed":"ไม่สามารถแสดงแอนิเมชันตัวอย่างสีย้อมผมได้",
 "Open player .plr file":"เปิดไฟล์ผู้เล่น .plr",
 "File opened successfully":"เปิดไฟล์สำเร็จ",
 "File open · No pending edits":"เปิดไฟล์แล้ว · ไม่มีการแก้ไขค้าง",
 "Hair color":"สีผม",
 "Skin color":"สีผิว",
 "Eye color":"สีตา",
 "Shirt color":"สีเสื้อ",
 "Pants color":"สีกางเกง",
 "Shoe color":"สีรองเท้า",
 "Buff & Debuff":"บัฟและดีบัฟ",
 "Clear history":"ล้างประวัติ",
 "Player file":"ไฟล์ผู้เล่น",
 "Select a slot to edit or clear a stored item.":"เลือกช่องเพื่อแก้ไขหรือล้างไอเทมที่จัดเก็บ",
 "Armor dyes":"สีย้อมชุดเกราะ",
 "Accessory dyes":"สีย้อมเครื่องประดับ",
 "Item in Equipment":"ไอเทมในอุปกรณ์"
});
applyWebSettings();



// Small dynamic labels and late-rendered states shared by all inventory-like pages.
Object.assign(WEB_TEXT,{
 "ต่ำสุด":"Min","สูงสุด":"Max","ช่อง":"Slot","บัฟและดีบัฟ":"Buff & Debuff",
 "แกลเลอรีทรงผม":"Hair style gallery","แกลเลอรีรูปแบบตัวละคร":"Skin variant gallery",
 "คลิกช่องที่ว่าง":"Click an empty","เลือกไอเทมก่อน แล้วคลิกช่องที่ว่าง":"Choose an item first, then click an empty",
 "เลือกไอเทมแล้ว · คลิกช่องที่ว่าง":"Item selected · click an empty",
 "เลือกไอเทมแล้ว · คลิกช่องคลังเก็บของที่ว่าง":"Item selected · click an empty Storage slot",
 "เลือกไอเทมแล้ว · คลิกช่องอุปกรณ์ที่ว่าง":"Item selected · click an empty Equipment slot",
 "เลือกไอเทมแล้ว · คลิกช่องเก็บของที่ว่าง":"Item selected · click an empty Inventory slot",
 "เลือกไอเทมแล้ว · คลิกช่องว่างเพื่อใส่":"Item selected · click an empty slot to add"
});
Object.assign(WEB_TEXT_TH,{
 "Min":"ต่ำสุด","Max":"สูงสุด","Slot":"ช่อง","Buff และ Debuff":"บัฟและดีบัฟ",
 "Hair style gallery":"แกลเลอรีทรงผม","Skin variant gallery":"แกลเลอรีรูปแบบตัวละคร",
 "Click an empty":"คลิกช่องที่ว่าง",
 "Choose an item first, then click an empty":"เลือกไอเทมก่อน แล้วคลิกช่องที่ว่าง",
 "Item selected · click an empty":"เลือกไอเทมแล้ว · คลิกช่องที่ว่าง",
 "Item selected · click an empty Storage slot":"เลือกไอเทมแล้ว · คลิกช่องคลังเก็บของที่ว่าง",
 "Item selected · click an empty Equipment slot":"เลือกไอเทมแล้ว · คลิกช่องอุปกรณ์ที่ว่าง",
 "Item selected · click an empty Inventory slot":"เลือกไอเทมแล้ว · คลิกช่องเก็บของที่ว่าง",
 "Choose an item, then click an empty Storage slot":"เลือกไอเทมก่อน แล้วคลิกช่องคลังเก็บของที่ว่าง"
});
applyWebSettings();

Object.assign(WEB_TEXT,{"เทอร์รา (Terraria)":"Terra"});
Object.assign(WEB_TEXT_TH,{"Terra":"เทอร์รา (Terraria)"});
applyWebSettings();
Object.assign(WEB_TEXT,{"Change":"Change"});
Object.assign(WEB_TEXT_TH,{"Change":"เปลี่ยน"});

// Apply every language dictionary after all late translation entries have been registered.
translateWebDOM();

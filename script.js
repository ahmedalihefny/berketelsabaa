const news = [
  {tag:"أخبار المركز",title:"تابع أحدث أخبار وفعاليات مركز بركة السبع",desc:"مساحة مخصصة لنشر الأخبار المحلية والتغطيات المصورة بعد مراجعتها واعتمادها.",icon:"📰",date:"آخر تحديث"},
  {tag:"أخبار القرى",title:"أخبار القرى التابعة لمركز بركة السبع",desc:"نافذة تجمع أخبار القرى والخدمات والمبادرات المجتمعية في مكان واحد.",icon:"🏘️",date:"آخر تحديث"},
  {tag:"خدمات",title:"دليل الخدمات والمعلومات التي تهم المواطنين",desc:"نعمل على تجميع بيانات الخدمات العامة وأرقام التواصل والعناوين المهمة.",icon:"🤝",date:"قريباً"}
];
const villages = ["مدينة بركة السبع","قرى المركز — تُضاف بعد اعتماد القائمة الرسمية","اختر قريتك — قريباً","دليل القرى — قريباً"];
document.getElementById("newsGrid").innerHTML = news.map(n=>`<article class="news-card"><div class="news-image">${n.icon}</div><div class="news-body"><span class="news-tag">${n.tag}</span><h3>${n.title}</h3><p>${n.desc}</p><div class="news-meta"><span>${n.date}</span><span>اقرأ المزيد ←</span></div></div></article>`).join("");
document.getElementById("villageList").innerHTML = villages.map(v=>`<div class="village-item"><span>◆</span>${v}</div>`).join("");
const now = new Date();
document.getElementById("today").textContent = new Intl.DateTimeFormat("ar-EG",{weekday:"long",year:"numeric",month:"long",day:"numeric"}).format(now);
document.getElementById("year").textContent = now.getFullYear();
document.getElementById("menuToggle").addEventListener("click",()=>document.getElementById("mainNav").classList.toggle("open"));
const popup = document.getElementById("welcomePopup");
if(!sessionStorage.getItem("portalPopupSeen")) setTimeout(()=>{popup.classList.add("show");popup.setAttribute("aria-hidden","false")},1800);
function closePopup(){popup.classList.remove("show");popup.setAttribute("aria-hidden","true");sessionStorage.setItem("portalPopupSeen","1")}
document.getElementById("closePopup").addEventListener("click",closePopup);
popup.addEventListener("click",e=>{if(e.target===popup)closePopup()});

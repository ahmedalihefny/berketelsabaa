const db=window.portalDb;const form=document.getElementById('business-form');const msg=document.getElementById('business-form-message');const $=id=>document.getElementById(id);const BUCKET='portal-media';
function say(t){msg.textContent=t;}function fileOk(f){return f&&['image/jpeg','image/png','image/webp'].includes(f.type)&&f.size<=5*1024*1024;}
async function fill(select,table){
 select.innerHTML='<option value="">جارٍ تحميل الأقسام…</option>';
 const {data,error}=await db.from(table).select('id,name,sort_order').order('sort_order',{ascending:true});
 if(error){select.innerHTML='<option value="">تعذر تحميل الأقسام</option>';say('تعذر تحميل الأقسام من قاعدة البيانات: '+error.message+' — تأكد من صلاحية قراءة الأقسام.');return false;}
 const active=(data||[]).filter(x=>x.name && x.id);
 select.innerHTML='<option value="">اختر القسم المناسب لنشاطك</option>';
 active.forEach(x=>{const o=document.createElement('option');o.value=x.id;o.textContent=x.name;select.append(o);});
 if(!active.length){select.innerHTML='<option value="">لا توجد أقسام متاحة حاليًا</option>';say('لا توجد أقسام مفعّلة. افتح لوحة المدير > إدارة الأقسام وفعّل الأقسام، أو نفّذ كود إصلاح الأقسام المرفق.');return false;}
 return true;
}
async function upload(file,folder){if(!fileOk(file))throw new Error('تأكد أن الصور JPG أو PNG أو WEBP وألا يتجاوز حجم الصورة 5 ميجابايت.');const ext=file.name.split('.').pop().toLowerCase();const path=`submissions/${crypto.randomUUID()}/${folder}-${crypto.randomUUID()}.${ext}`;const {error}=await db.storage.from(BUCKET).upload(path,file,{cacheControl:'3600',upsert:false,contentType:file.type});if(error)throw error;return db.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;}
function egyptPhone(value){
 let d=String(value||'').replace(/[٠-٩]/g,ch=>'٠١٢٣٤٥٦٧٨٩'.indexOf(ch)).replace(/[۰-۹]/g,ch=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(ch)).replace(/\D/g,'');
 if(!d)return '';
 if(d.startsWith('0020')) d=d.slice(4);
 else if(d.startsWith('20')) d=d.slice(2);
 if(d.startsWith('0')) d=d.slice(1);
 return '+20'+d;
}
form.addEventListener('submit',async e=>{e.preventDefault();const cover=$('cover-file').files[0],gallery=[...$('gallery-files').files],menus=[...$('menu-files').files];if(!fileOk(cover)){say('اختر صورة رئيسية صالحة بحد أقصى 5 ميجابايت.');return;}if(gallery.length>8||menus.length>8){say('الحد الأقصى 8 صور إضافية و8 صور للمنيو.');return;}if([...gallery,...menus].some(f=>!fileOk(f))){say('يوجد ملف غير صالح. استخدم JPG أو PNG أو WEBP بحجم لا يتجاوز 5 ميجابايت.');return;}
const btn=form.querySelector('[type=submit]');btn.disabled=true;btn.textContent='جارٍ إرسال الطلب…';try{const coverUrl=await upload(cover,'cover');const fd=new FormData(form);if(!fd.get('category_id'))throw new Error('اختر القسم الذي ينتمي إليه نشاطك.');const payload={business_name:fd.get('business_name').trim(),owner_name:fd.get('owner_name').trim(),phone:egyptPhone(fd.get('phone')),whatsapp:fd.get('whatsapp').trim()?egyptPhone(fd.get('whatsapp')):null,location_url:fd.get('location_url').trim()||null,description:fd.get('description').trim()||null,category_id:fd.get('category_id'),address:fd.get('address').trim(),cover_image_url:coverUrl};const {data:submission,error}=await db.from('business_submissions').insert(payload).select('id').single();if(error)throw error;const media=[];for(const f of gallery)media.push({submission_id:submission.id,media_url:await upload(f,'gallery'),media_type:'gallery'});for(const f of menus)media.push({submission_id:submission.id,media_url:await upload(f,'menu'),media_type:'menu'});if(media.length){const {error:mediaError}=await db.from('business_submission_media').insert(media);if(mediaError)throw mediaError;}form.reset();say('تمت إضافة نشاطك بنجاح، وأصبح ظاهرًا في دليل المحلات.');}catch(err){console.error(err);say('لم يتم إرسال الطلب: '+(err.message||'حدث خطأ غير معروف'));}finally{btn.disabled=false;btn.textContent='إضافة النشاط إلى الدليل';}});
if(db){fill($('business-category'),'business_categories');}else{say('تعذر الاتصال بقاعدة البيانات. تحقق من إعدادات Supabase.');$('business-category').innerHTML='<option value="">تعذر الاتصال</option>';}

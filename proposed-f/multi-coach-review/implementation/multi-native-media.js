function mountNativeMedia(frame, context, currentUser, coach) {
  const doc = frame.document;
  const root = doc.querySelector(coach ? "#main" : "main");
  const page = coach ? doc.body.dataset.scopedRoute : doc.body.dataset.icareModule;
  if (!root || (coach ? !["clients","notes"].includes(page) : !["profile","photos"].includes(page))) return;
  if (root.querySelector("[data-private-media]")) return;
  const session = context();
  const user = currentUser();
  if (!session || !user) return;
  const permissionFingerprint=value=>JSON.stringify(Object.entries(value?.permissions||{}).sort(([a],[b])=>a.localeCompare(b)));
  const permissionsAtMount=permissionFingerprint(session);
  const active = () => {
    const latest=context();
    return latest?.clientId===session.clientId&&currentUser()===user&&panel.isConnected&&root.contains(panel)&&
      (coach||permissionFingerprint(latest)===permissionsAtMount);
  };
  const make = (tag, text) => {
    const node = doc.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  const panel = make("section");
  panel.className = "card";
  panel.dataset.privateMedia = "";
  panel.append(make("h3","Private media"));
  const feedback = make("p");
  feedback.setAttribute("role","status");
  panel.append(feedback);
  root.append(panel);
  async function call(kind, digest, init={}, permitted=()=>true) {
    if (!active()) throw Error("Session changed");
    const token = await user.getIdToken();
    if (!active() || !permitted()) throw Error("Session or consent changed");
    const path = "/api/media/"+encodeURIComponent(session.clientId)+"/"+kind+(digest?"/"+digest:"");
    const response = await fetch(path,{...init,cache:'no-store',headers:{...init.headers,Authorization:"Bearer "+token}});
    if (!active() || !response.ok) throw Error("Media request failed");
    return response;
  }
  for (const [kind,label,mime,max,uploadPermission,readPermission] of [
    ["avatar","Profile picture","image/png",2*1024*1024],
    ["attachment","Attachments","application/pdf",5*1024*1024],
    ["client-photo","Progress photos","image/png",4*1024*1024,"uploadPhotos","viewPhotos"],
    ["client-document","Client resources and documents","application/pdf",5*1024*1024,"uploadDocuments","viewResources"]
  ]) {
    if (!coach && ((kind==="attachment" && session.permissions.viewResources!==true)||(kind==="avatar" && session.permissions.viewProfile!==true))) continue;
    const clientFile=Boolean(uploadPermission);
    if(clientFile&&!coach&&page!=="photos"&&!(kind==="client-document"&&page==="profile"&&session.permissions.viewResources===true))continue;
    const canUpload=coach?!clientFile:clientFile&&page==="photos"&&session.permissions[uploadPermission]===true;
    const canRead=coach||!clientFile||session.permissions[readPermission]===true;
    const consentControls=clientFile&&!coach&&page==="photos";
    if(!canRead&&!canUpload&&!consentControls)continue;
    const section = make("div");
    const list = make("div");
    section.append(make("h4",label),list);
    panel.append(section);
    let generation=0,consentRevision=0;
    const objectUrls=new Set();
    const revokeUrl=url=>{if(objectUrls.delete(url))frame.URL.revokeObjectURL(url);};
    const clearList=()=>{for(const url of objectUrls)revokeUrl(url);list.replaceChildren();};
    const observer=new frame.MutationObserver(()=>{if(!panel.isConnected||!active()){for(const url of objectUrls)revokeUrl(url);observer.disconnect();if(panel.isConnected&&!active())panel.remove();}});
    observer.observe(doc.documentElement,{childList:true,subtree:true});
    frame.addEventListener("pagehide",()=>{for(const url of objectUrls)revokeUrl(url);observer.disconnect();},{once:true});
    const display = ids => {
      clearList();
      const valid = Array.isArray(ids) ? ids.filter(id=>typeof id==="string"&&/^[a-f0-9]{64}$/.test(id)).slice(0,50) : [];
      if (!valid.length) list.append(make("p","No files available."));
      for (const [index,id] of valid.entries()) {
        const button = make("button",mime==="image/png" ? "View picture "+(index+1) : "Download attachment "+(index+1));
        button.className = coach ? "pill" : "btn";
        button.type = "button";
        button.onclick = async () => {
          button.disabled = true;
          const version=generation;
          try {
            const response = await call(kind,id);
            const blob = await response.blob();
            if (!active() || generation!==version || !button.isConnected || blob.type!==mime) throw Error("Unexpected content type");
            const url = frame.URL.createObjectURL(blob);
            objectUrls.add(url);
            const item = make(mime==="image/png"?"img":"a",mime==="image/png"?"":"Download PDF");
            if (mime==="image/png") {
              item.alt = "Client profile picture";
              item.addEventListener("load",()=>revokeUrl(url),{once:true});
              item.addEventListener("error",()=>revokeUrl(url),{once:true});
              item.src=url;
              button.replaceWith(item);
            } else {
              item.href=url;
              item.download="attachment.pdf";
              item.addEventListener("click",()=>setTimeout(()=>revokeUrl(url),30000),{once:true});
              frame.addEventListener("pagehide",()=>revokeUrl(url),{once:true});
              button.replaceWith(item);
            }
          } catch {
            if(active()) feedback.textContent="Could not open this file.";
          } finally {button.disabled=false;}
        };
        list.append(button);
      }
    };
    const refresh = async () => {
      if(!canRead)return;
      const version=++generation;
      try {
        const result = await (await call(kind)).json();
        if(active()&&version===generation) display(result.items);
      } catch {if(active()&&version===generation){clearList();list.append(make("p","Files are unavailable."));}}
    };
    if(canUpload||consentControls){
      let granted=coach;
      const form=make("form");
      const field=make("label",mime==="image/png"?(kind==="avatar"?"Upload a PNG profile picture":"Upload a PNG progress photo"):"Upload a PDF attachment");
      const input=make("input");
      input.type="file";input.accept=mime;input.required=true;
      if(coach){input.id=kind==="avatar"?"profilePhotoFile":"wsFiles";field.htmlFor=input.id;}
      const submit=make("button","Upload");
      submit.type="submit";submit.className="pill";
      field.append(input);
      form.append(field,submit);
      form.hidden=!granted||!canUpload;
      if(consentControls){
        const consent=make("label","Allow this portal and my coach to access these files through private Cloudinary storage.");
        consent.className="check";
        const checkbox=make("input");
        checkbox.type="checkbox";
        checkbox.disabled=true;
        consent.prepend(checkbox);
        section.append(consent);
        const revoke=make("p","Clearing this checkbox revokes access and stops future uploads. Stored copies are retained.");
        revoke.className="small muted";
        section.append(revoke);
        const showConsent=value=>{
          granted=value;
          checkbox.checked=value;
          form.hidden=!value||!canUpload;
          if(!value){generation++;clearList();}
        };
        void call(kind,"consent").then(r=>r.json()).then(r=>{
          if(active()){
            showConsent(r.granted===true);
            checkbox.disabled=!canUpload&&!granted;
            if(!canRead&&!canUpload&&!granted)section.hidden=true;
            if(granted)void refresh();
          }
        }).catch(()=>{if(active())feedback.textContent="Consent is unavailable.";});
        checkbox.onchange=async()=>{
          const next=checkbox.checked;
          checkbox.disabled=true;
          form.hidden=true;
          granted=false;
          consentRevision++;
          generation++;
          clearList();
          try{
            await call(kind,"consent",{method:"POST",headers:{"Content-Type":"application/json"},body:String(next)});
            if(active()){showConsent(next);if(next)await refresh();}
          }catch{if(active()){
            showConsent(false);
            try{const server=await (await call(kind,'consent')).json();if(active()){showConsent(server.granted===true);if(server.granted===true)await refresh();}}
            catch{if(active()){checkbox.disabled=true;feedback.textContent='Consent status unavailable. Reload before changing it again.';return;}}
            if(active())feedback.textContent='Consent change was not confirmed; server status restored.';
          }}
          if(active())checkbox.disabled=!canUpload&&!granted;
        };
      }
      section.append(form);
      form.addEventListener("submit",async event=>{
        event.preventDefault();
        event.stopImmediatePropagation();
        if(submit.disabled||!canUpload||!granted)return;
        submit.disabled=true;
        const revision=consentRevision;
        try{
          const file=input.files?.[0];
          if(!file||file.type!==mime||file.size>max||file.size===0)throw Error("Invalid file");
          const hash=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
          const id=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,"0")).join("");
          if(!active()||!granted||revision!==consentRevision)throw Error('Consent or session changed');
          await call(kind,id,{method:"POST",headers:{"Content-Type":mime},body:file},()=>granted&&revision===consentRevision);
          if(active()&&granted&&revision===consentRevision){
            feedback.textContent="Upload confirmed.";
            form.reset();
            await refresh();
          }
        }catch{if(active())feedback.textContent="Upload not confirmed. Check the file and retry.";}
        finally{submit.disabled=false;}
      });
    }
    if(!consentControls)void refresh();
  }
}


window.__icareScopedCoachCommunication = async (source,cid) => {
 const session=c.session;
 if(source!==inner()||!scoped||scoped.clientId!==cid||session?.role!=="coach"||c.target!==cid)throw Error("Access denied");
 const value=await adapter.communicationFromServer(cid);
 if(source!==inner()||!scoped||scoped.clientId!==cid||c.session!==session||c.target!==cid)throw Error("Session changed");
 if(!value||typeof value.read!=="boolean"||typeof value.send!=="boolean"||(value.send&&!value.read))throw Error("Messaging settings unavailable");
 return {read:value.read,send:value.send};
};

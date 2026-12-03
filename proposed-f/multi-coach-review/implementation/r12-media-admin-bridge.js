window.__icareScopedCoachMediaPermissions = async (source,cid) => {
 const session=c.session;
 if(source!==inner()||!scoped||scoped.clientId!==cid||session?.role!=="coach"||c.target!==cid)throw Error("Access denied");
 const value=await adapter.permissionsFromServer(cid);
 if(source!==inner()||!scoped||scoped.clientId!==cid||c.session!==session||c.target!==cid)throw Error("Session changed");
 return r12MediaPermissionSnapshot(value);
};

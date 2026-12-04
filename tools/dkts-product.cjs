'use strict';
// The lab edition settings from product.json: name, icon, app id, default workspace and update address.
// Plugins up to 0.8.106 answer only the names in olderCloseEvents; unsaved results and outputs depend on them.
const freeze=value=>{
 if(value&&typeof value==='object'){for(const item of Object.values(value))freeze(item);Object.freeze(value);}
 return value;
};
module.exports=freeze(require('../product.json'));

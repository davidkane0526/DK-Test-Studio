'use strict';
self.DKDSTaskDefinition=Object.freeze({run({type,input}){
 if(type==='index')return self.DKTSPlotWorkerProjection.indexBlock(input,self.DKTSPlotWorkerModel);
 if(type==='reduce')return self.DKTSPlotWorkerProjection.reduceBatch(input);
 throw Error('Unknown plot projection');
}});

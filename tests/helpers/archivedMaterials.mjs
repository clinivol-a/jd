import {uploadBusinessFile} from '../../server/unified/files.mjs';
import {fixtureBytes} from '../../src/sales/orderFixtures.mjs';
export function archivedMaterials(service,actor,orderId){
 return [uploadBusinessFile(service.shared||service,actor,{orderId,file:{name:'synthetic-source.dcm',content:Buffer.from(fixtureBytes(3)).toString('base64')}})];
}

import {describe, expect, it} from 'vitest';
import {parseServerUpdateRequirement} from './serverUpdateConfig';
import {DEFAULT_REMOTE_UPDATE_VALUES} from './updateConfig';

const old = {platform:'android',currentBuild:35,minimumBuild:36,updateRequired:true,storeUrl:'https://play.google.com/store/apps/details?id=com.faithlog.app',title:'update',message:'new version'};
describe('server update-policy response',()=>{
  it('blocks older native builds and permits equal builds',()=>{
    expect(parseServerUpdateRequirement(old,'android',35)).toMatchObject({required:true,title:'update'});
    expect(parseServerUpdateRequirement({...old,minimumBuild:35,updateRequired:false},'android',35)).toEqual({required:false});
  });
  it('rejects inconsistent, invalid or mismatched policies',()=>{
    for(const value of [null,{...old,platform:'ios'},{...old,currentBuild:34},{...old,minimumBuild:1.5},{...old,updateRequired:false}]){
      expect(()=>parseServerUpdateRequirement(value,'android',35)).toThrow();
    }
  });
  it('falls back to the official store when a URL is unsafe',()=>{
    expect(parseServerUpdateRequirement({...old,storeUrl:'https://example.com'},'android',35)).toMatchObject({required:true,storeUrl:DEFAULT_REMOTE_UPDATE_VALUES.android_store_url});
  });
});

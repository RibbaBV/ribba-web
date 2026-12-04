import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inschrijfCategorieen } from '../lib/register-categorieen.ts';
test('alleen actief schoolaanbod, met landelijke code en eigen label',()=>{
 assert.deepEqual(inschrijfCategorieen([
  {lesson_category_code:'A2',category_code:'motor-35kw',display_name:'Motor A2',is_active:true},
  {lesson_category_code:'B',display_name:'Auto',is_active:false},
  {lesson_category_code:'A2',display_name:'Motor A2',is_active:true},
 ]),[{value:'A2',label:'Motor A2'}]);
 assert.deepEqual(inschrijfCategorieen([]),[]);
});

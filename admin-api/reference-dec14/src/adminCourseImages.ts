import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { localData } from "./storefrontState.js";
import { failure } from "./adminClassData.js";
import { saveCourseWorkspace } from "./adminCourseWorkspace.js";

export const courseImageRoot=path.join(localData,"course-covers");
export const maxCourseImageBytes=5*1024*1024;

export async function uploadCourseImage(id:number,store:number,bytes:Buffer,contentType:string) {
  if(!bytes.length || bytes.length>maxCourseImageBytes)return failure("Choose a PNG or JPEG image up to 5 MB.");
  const isPng=contentType==="image/png" && bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
  const isJpeg=contentType==="image/jpeg" && bytes[0]===255 && bytes[1]===216 && bytes[2]===255;
  if(!isPng&&!isJpeg)return failure("Choose a valid PNG or JPEG image.");
  const file = randomUUID()+(isPng?".png":".jpg");
  const destination=path.join(courseImageRoot,file);
  await mkdir(courseImageRoot,{recursive:true});
  await writeFile(destination,bytes,{flag:"wx"});
  try {
    const result=await saveCourseWorkspace({id:String(id),store:String(store),tab:"image",course_image_url:"/media/react-course-covers/"+file});
    if(!result.success)await unlink(destination);
    return result;
  } catch(error) {
    await unlink(destination);
    throw error;
  }
}


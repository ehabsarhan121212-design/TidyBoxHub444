use jni::JNIEnv;
use jni::objects::{JClass, JString};
use jni::sys::jstring;
use sha2::{Sha256, Digest};

#[no_mangle]
pub extern "system" fn Java_com_example_engine_RustBridge_calculateSha256(
    env: JNIEnv,
    _class: JClass,
    input: JString,
) -> jstring {
    let input_str: String = env.get_string(&input).expect("Invalid string").into();
    let mut hasher = Sha256::new();
    hasher.update(input_str.as_bytes());
    let result = hasher.finalize();
    let hex_str = format!("{:x}", result);
    env.new_string(hex_str).expect("Couldn't create java string").into_raw()
}

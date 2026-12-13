const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

initializeApp();

const ADMIN_UID = '24BDYxsEI0UnOCJAFkt36ohbg0h2';

const auth = getAuth();
const db = getFirestore();

// সৌদি মোবাইল নম্বর যাচাই
function normalizePhone(value) {
  let phone = String(value || '').trim().replace(/\D/g, '');

  if (phone.startsWith('00966')) {
    phone = '0' + phone.slice(5);
  } else if (phone.startsWith('966')) {
    phone = '0' + phone.slice(3);
  }

  if (!/^05\d{8}$/.test(phone)) {
    throw new HttpsError(
      'invalid-argument',
      'সৌদি মোবাইল নম্বর 05 দিয়ে শুরু করে ১০ ডিজিট লিখুন।'
    );
  }

  return phone;
}

// নতুন সদস্য তৈরি
exports.createMemberAccount = onCall(
  { region: 'us-central1' },
  async (request) => {

    // শুধু Admin সদস্য তৈরি করতে পারবেন
    if (!request.auth || request.auth.uid !== ADMIN_UID) {
      throw new HttpsError(
        'permission-denied',
        'শুধু Admin নতুন সদস্য তৈরি করতে পারবেন।'
      );
    }

    const name = String(request.data?.name || '').trim();
    const phone = normalizePhone(request.data?.phone);
    const password = String(request.data?.password || '');

    if (name.length < 2 || name.length > 80) {
      throw new HttpsError(
        'invalid-argument',
        'সদস্যের নাম ২ থেকে ৮০ অক্ষরের মধ্যে দিন।'
      );
    }

    if (password.length < 6 || password.length > 128) {
      throw new HttpsError(
        'invalid-argument',
        'পাসওয়ার্ড কমপক্ষে ৬ অক্ষরের হতে হবে।'
      );
    }

    const email = `${phone}@saudihomemess.app`;

    let userRecord = null;

    try {
      // Firebase Authentication-এ সদস্য তৈরি
      userRecord = await auth.createUser({
        email: email,
        password: password,
        displayName: name,
        disabled: false
      });

      // Firestore-এ সদস্যের তথ্য সংরক্ষণ
      await db.collection('users').doc(userRecord.uid).set({
        uid: userRecord.uid,
        name: name,
        phone: phone,
        role: 'member',
        active: true,
        createdAt: FieldValue.serverTimestamp()
      });

      return {
        success: true,
        uid: userRecord.uid,
        name: name,
        phone: phone
      };

    } catch (error) {

      // Firestore-এ সমস্যা হলে তৈরি হওয়া Auth account মুছে ফেলা
      if (userRecord) {
        await auth.deleteUser(userRecord.uid).catch((deleteError) => {
          console.error('Cleanup failed:', deleteError);
        });
      }

      // আগে থেকেই নম্বর ব্যবহার করা হলে
      if (error.code === 'auth/email-already-exists') {
        throw new HttpsError(
          'already-exists',
          'এই মোবাইল নম্বর আগে ব্যবহার করা হয়েছে।'
        );
      }

      // আগে থেকে তৈরি করা HttpsError ফেরত দেওয়া
      if (error instanceof HttpsError) {
        throw error;
      }

      // আসল সমস্যাটি Firebase Logs-এ দেখানো
      console.error('createMemberAccount failed:', {
        code: error.code,
        message: error.message,
        stack: error.stack
      });

      // আপাতত আসল error message দেখানো হচ্ছে
      throw new HttpsError(
        'internal',
        'সমস্যা: ' + (error.message || error.code || 'অজানা সমস্যা')
      );
    }
  }
);

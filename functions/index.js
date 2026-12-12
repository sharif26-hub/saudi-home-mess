const { onCall, HttpsError } = require('firebase-functions/v2/https');
const { initializeApp } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');

initializeApp();

const ADMIN_UID = '24BDYxsEI0UnOCJAFkt36ohbg0h2';
const auth = getAuth();
const db = getFirestore();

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

exports.createMemberAccount = onCall(
  { region: 'us-central1' },
  async (request) => {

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

    try {
      const userRecord = await auth.createUser({
        email,
        password,
        displayName: name,
        disabled: false
      });

      try {
        await db.collection('users').doc(userRecord.uid).set({
          uid: userRecord.uid,
          name,
          phone,
          role: 'member',
          active: true,
          createdAt: FieldValue.serverTimestamp()
        });
      } catch (error) {
        await auth.deleteUser(userRecord.uid).catch(() => {});
        throw error;
      }

      return {
        success: true,
        uid: userRecord.uid,
        phone
      };

    } catch (error) {
      if (error instanceof HttpsError) throw error;

      if (error.code === 'auth/email-already-exists') {
        throw new HttpsError(
          'already-exists',
          'এই মোবাইল নম্বর আগে ব্যবহার করা হয়েছে।'
        );
      }

      console.error('createMemberAccount failed:', error);

      throw new HttpsError(
        'internal',
        'সদস্য তৈরি করা যায়নি। আবার চেষ্টা করুন।'
      );
    }
  }
);

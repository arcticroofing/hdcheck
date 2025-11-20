import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Image,
  Linking,
  Alert,
  TextInput,
  Share,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { getSession, clearSession } from '../services/authService';
import { supabase } from '../services/supabase';
import * as Notifications from 'expo-notifications';
import * as Haptics from 'expo-haptics';
import { registerForPushNotifications } from '../services/notificationService';
import { PhotoGallery } from '../components/PhotoGallery';
import { BarChart3, CheckCircle2, Camera, Megaphone, LogOut, Phone, Mail, MessageCircle, Gift, Star, Send, Copy } from 'lucide-react-native';

export const HomeownerDashboard = ({ navigation }: any) => {
  const [homeowner, setHomeowner] = useState<any>(null);
  const [project, setProject] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'stages' | 'photos' | 'updates' | 'more'>('overview');

  // Referral states
  const [referralForm, setReferralForm] = useState({
    name: '',
    phone: '',
    email: '',
    notes: '',
  });
  const [submittingReferral, setSubmittingReferral] = useState(false);
  const [referrals, setReferrals] = useState<any[]>([]);
  const [referralStats, setReferralStats] = useState({
    total: 0,
    pending: 0,
    contacted: 0,
    signed: 0,
    approved: 0,
    totalEarned: 0,
  });

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    const setupNotifications = async () => {
      try {
        const token = await registerForPushNotifications();
        if (token) {
          console.log('✅ Push token:', token);
        }
      } catch (error) {
        console.error('❌ Notification setup error:', error);
      }
    };
    
    setupNotifications();
  }, []);

  useEffect(() => {
    if (!homeowner?.projectId) {
      console.log('⚠️ No homeowner projectId yet, skipping subscription');
      return;
    }

    console.log('🔔 Setting up real-time subscription for:', homeowner.projectId);

    const channel = supabase
      .channel('project-changes')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'projects',
          filter: `id=eq.${homeowner.projectId}`,
        },
        async (payload) => {
          console.log('🔄 Real-time update received:', payload);
          
          const oldData = payload.old as any;
          const newData = payload.new as any;
          
          let notificationTitle = 'Project Updated! 🔔';
          let notificationBody = 'Your project has been updated.';
          
          if (oldData && newData) {
            if (JSON.stringify(oldData.stages) !== JSON.stringify(newData.stages)) {
              const oldStages = oldData.stages || [];
              const newStages = newData.stages || [];
              
              const completedStages = newStages.filter((stage: any, index: number) => {
                const oldStage = oldStages[index];
                return stage.completed && (!oldStage || !oldStage.completed);
              });
              
              if (completedStages.length > 0) {
                notificationTitle = 'Stage Completed! ✅';
                notificationBody = `${completedStages[0].name} has been completed`;
                if (completedStages.length > 1) {
                  notificationBody += ` and ${completedStages.length - 1} more`;
                }
              }
            }
            
            if (JSON.stringify(oldData.photos) !== JSON.stringify(newData.photos)) {
              const oldPhotos = oldData.photos || [];
              const newPhotos = newData.photos || [];
              
              if (newPhotos.length > oldPhotos.length) {
                const photosAdded = newPhotos.length - oldPhotos.length;
                notificationTitle = 'New Photo Added! 📷';
                notificationBody = photosAdded === 1
                  ? 'A new image was added to your project gallery'
                  : `${photosAdded} new images were added to your project gallery`;
              }
            }
            
            if (oldData.progress !== newData.progress) {
              if (newData.progress === 100) {
                notificationTitle = 'Project Completed! 🎉';
                notificationBody = 'Congratulations! Your project is complete!';
              } else if (newData.progress > oldData.progress) {
                notificationTitle = 'Progress Updated! 📊';
                notificationBody = `Project is now ${newData.progress}% complete`;
              }
            }
          }
          
          const session = await getSession();
          if (session) {
            const { data } = await supabase
              .from('projects')
              .select(`
                *,
                manager:managers (
                  name,
                  email,
                  phone,
                  photo
                )
              `)
              .eq('id', session.projectId)
              .single();

            if (data) {
              const { data: updatesData } = await supabase
                .from('project_updates')
                .select('*')
                .eq('project_id', session.projectId)
                .order('date', { ascending: false });

              const projectData = {
                id: data.id,
                homeownerName: data.homeowner_name,
                address: data.address,
                projectType: data.project_type,
                status: data.status,
                startDate: data.start_date,
                estimatedCompletion: data.estimated_completion,
                projectManager: data.manager?.name || data.project_manager,
                managerPhoto: data.manager?.photo,
                managerPhone: data.manager?.phone,
                managerEmail: data.manager?.email,
                budget: data.budget,
                progress: data.progress,
                stages: data.stages || [],
                photos: data.photos || [],
                scope: data.scope || [],
                updates: (updatesData || []).map((update) => ({
                  id: update.id,
                  date: update.date,
                  title: update.title,
                  description: update.description,
                  author: update.author,
                  photos: update.photos || [],
                })),
              };
              setProject(projectData);
              console.log('✅ Project updated from real-time event');
            }
          }
          
          try {
            await Notifications.scheduleNotificationAsync({
              content: {
                title: notificationTitle,
                body: notificationBody,
                sound: true,
                data: { projectId: homeowner.projectId },
              },
              trigger: null,
            });
            console.log('✅ Notification sent:', notificationTitle);
          } catch (notifError) {
            console.error('❌ Notification error:', notifError);
          }
        }
      )
      .subscribe((status) => {
        console.log('📡 Subscription status:', status);
      });

    return () => {
      console.log('🧹 Cleaning up subscription');
      channel.unsubscribe();
    };
  }, [homeowner?.projectId]);

  useEffect(() => {
    if (!homeowner?.projectId) return;

    console.log('📢 Setting up project updates subscription');

    const updatesChannel = supabase
      .channel('project-updates-changes')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'project_updates',
          filter: `project_id=eq.${homeowner.projectId}`,
        },
        async (payload) => {
          console.log('📢 New update received:', payload);
          
          const newUpdate = payload.new as any;
          
          const notificationTitle = `New Update: ${newUpdate.title}`;
          const notificationBody = newUpdate.description;
          
          await loadData();
          
          try {
            await Notifications.scheduleNotificationAsync({
              content: {
                title: notificationTitle,
                body: notificationBody,
                sound: true,
                data: { projectId: homeowner.projectId, updateId: newUpdate.id },
              },
              trigger: null,
            });
            console.log('✅ Update notification sent');
          } catch (error) {
            console.error('❌ Update notification error:', error);
          }
        }
      )
      .subscribe((status) => {
        console.log('📡 Updates subscription status:', status);
      });

    return () => {
      console.log('🧹 Cleaning up updates subscription');
      updatesChannel.unsubscribe();
    };
  }, [homeowner?.projectId]);

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        console.log('📱 Notification tapped:', response);
        loadData();
      }
    );

    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (homeowner?.id) {
      loadReferrals();
    }
  }, [homeowner?.id]);

  useEffect(() => {
    if (!homeowner?.id) return;

    console.log('🎁 Setting up referral real-time subscription');

    const channel = supabase
      .channel('referral-updates')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'referrals',
          filter: `referrer_id=eq.${homeowner.id}`,
        },
        async (payload) => {
          console.log('🔄 Referral updated:', payload);
          
          const eventType = payload.eventType;
          const newData = payload.new as any;
          const oldData = payload.old as any;
          
          // Reload referrals
          loadReferrals();
          
          // Send notification based on status change
          if (eventType === 'UPDATE' && oldData && newData) {
            let notificationTitle = '';
            let notificationBody = '';
            let hapticType: any = Haptics.NotificationFeedbackType.Success;
            
            if (oldData.status !== newData.status) {
              switch (newData.status) {
                case 'contacted':
                  notificationTitle = '📞 Referral Contacted!';
                  notificationBody = `We've reached out to ${newData.referred_name}. They're interested!`;
                  hapticType = Haptics.NotificationFeedbackType.Success;
                  break;
                case 'signed':
                  notificationTitle = '✍️ Referral Signed!';
                  notificationBody = `${newData.referred_name} signed a contract! You're one step closer to your reward.`;
                  hapticType = Haptics.NotificationFeedbackType.Success;
                  break;
                case 'approved':
                  const isIgloo = newData.reward_amount >= 400;
                  notificationTitle = isIgloo ? '🏔️ Igloo Unlocked!' : '🧊 Ice Cube Earned!';
                  notificationBody = `Congratulations! ${newData.referred_name}'s project is complete. You earned $${newData.reward_amount}!`;
                  hapticType = Haptics.NotificationFeedbackType.Success;
                  
                  // Extra celebration haptic for igloo!
                  if (isIgloo) {
                    setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy), 100);
                    setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy), 300);
                    setTimeout(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy), 500);
                  }
                  break;
                case 'rejected':
                  notificationTitle = '❌ Referral Update';
                  notificationBody = `Unfortunately, ${newData.referred_name} decided not to proceed.`;
                  hapticType = Haptics.NotificationFeedbackType.Warning;
                  break;
              }
              
              if (notificationTitle) {
                try {
                  // Haptic feedback
                  await Haptics.notificationAsync(hapticType);
                  
                  // Push notification
                  await Notifications.scheduleNotificationAsync({
                    content: {
                      title: notificationTitle,
                      body: notificationBody,
                      sound: true,
                      data: {
                        referralId: newData.id,
                        status: newData.status,
                        reward: newData.reward_amount
                      },
                    },
                    trigger: null,
                  });
                  console.log('✅ Referral notification sent:', notificationTitle);
                } catch (error) {
                  console.error('❌ Notification error:', error);
                }
              }
            }
          }
          
          // New referral inserted
          if (eventType === 'INSERT') {
            await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          }
        }
      )
      .subscribe((status) => {
        console.log('📡 Referral subscription status:', status);
      });

    return () => {
      console.log('🧹 Cleaning up referral subscription');
      channel.unsubscribe();
    };
  }, [homeowner?.id]);

  const loadData = async () => {
    console.log('🔄 Loading data...');
    setError(null);
    
    try {
      const session = await getSession();
      console.log('📦 Session:', session);
      
      if (!session) {
        console.log('❌ No session found, redirecting to login');
        navigation.replace('HomeownerLogin');
        return;
      }

      setHomeowner(session);
      console.log('✅ Homeowner set:', session.name);
      console.log('🔍 Fetching project ID:', session.projectId);

      const { data, error: supabaseError } = await supabase
        .from('projects')
        .select(`
          *,
          manager:managers (
            name,
            email,
            phone,
            photo
          )
        `)
        .eq('id', session.projectId)
        .single();

      console.log('📊 Supabase response:', { data, error: supabaseError });

      if (supabaseError) {
        console.error('❌ Supabase error:', supabaseError);
        setError(`Database error: ${supabaseError.message}`);
        setLoading(false);
        return;
      }

      if (data) {
        console.log('✅ Project data received:', data);
        
        const { data: updatesData } = await supabase
          .from('project_updates')
          .select('*')
          .eq('project_id', session.projectId)
          .order('date', { ascending: false });

        const projectData = {
          id: data.id,
          homeownerName: data.homeowner_name,
          address: data.address,
          projectType: data.project_type,
          status: data.status,
          startDate: data.start_date,
          estimatedCompletion: data.estimated_completion,
          projectManager: data.manager?.name || data.project_manager,
          managerPhoto: data.manager?.photo,
          managerPhone: data.manager?.phone,
          managerEmail: data.manager?.email,
          budget: data.budget,
          progress: data.progress,
          stages: data.stages || [],
          photos: data.photos || [],
          scope: data.scope || [],
          updates: (updatesData || []).map((update) => ({
            id: update.id,
            date: update.date,
            title: update.title,
            description: update.description,
            author: update.author,
            photos: update.photos || [],
          })),
        };
        console.log('✅ Project formatted:', projectData);
        setProject(projectData);
      } else {
        console.log('⚠️ No project data found');
        setError('No project found for your account');
      }
    } catch (err: any) {
      console.error('❌ Catch error:', err);
      setError(`Error: ${err.message || err}`);
    }

    setLoading(false);
    console.log('✅ Loading complete');
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadData();
    setRefreshing(false);
  };

  const handleLogout = async () => {
    await clearSession();
    navigation.replace('HomeownerLogin');
  };

  const handleCall = () => {
    if (project.managerPhone) {
      Linking.openURL(`tel:${project.managerPhone}`);
    } else {
      Alert.alert('No Phone Number', 'Manager phone number not available');
    }
  };

  const handleSMS = () => {
    if (project.managerPhone) {
      Linking.openURL(`sms:${project.managerPhone}`);
    } else {
      Alert.alert('No Phone Number', 'Manager phone number not available');
    }
  };

  const handleEmail = () => {
    if (project.managerEmail) {
      Linking.openURL(`mailto:${project.managerEmail}`);
    } else {
      Alert.alert('No Email', 'Manager email not available');
    }
  };

  const handleSubmitReferral = async () => {
    if (!referralForm.name.trim() || !referralForm.phone.trim()) {
      Alert.alert('Missing Information', 'Please enter your friend\'s name and phone number.');
      return;
    }

    setSubmittingReferral(true);

    try {
      const { error } = await supabase
        .from('referrals')
        .insert({
          referrer_id: homeowner.id,
          referrer_name: homeowner.name,
          referrer_email: homeowner.email,
          referrer_project_id: project.id,
          referred_name: referralForm.name,
          referred_phone: referralForm.phone,
          referred_email: referralForm.email || null,
          notes: referralForm.notes || null,
          status: 'pending',
          reward_amount: 0,
        });

      if (error) throw error;

      // Haptic feedback on success
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      Alert.alert(
        'Referral Submitted! 🎉',
        'Thank you! We\'ll review your referral and reach out to your friend soon.',
        [{ text: 'OK' }]
      );

      setReferralForm({ name: '', phone: '', email: '', notes: '' });
      loadReferrals();
    } catch (error) {
      console.error('Error submitting referral:', error);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert('Error', 'Failed to submit referral. Please try again.');
    } finally {
      setSubmittingReferral(false);
    }
  };

  const loadReferrals = async () => {
    if (!homeowner?.id) return;
    
    const { data, error } = await supabase
      .from('referrals')
      .select('*')
      .eq('referrer_id', homeowner.id)
      .order('created_at', { ascending: false });
    
    if (error) {
      console.error('Error loading referrals:', error);
      return;
    }

    setReferrals(data || []);

    const stats = {
      total: data?.length || 0,
      pending: data?.filter(r => r.status === 'pending').length || 0,
      contacted: data?.filter(r => r.status === 'contacted').length || 0,
      signed: data?.filter(r => r.status === 'signed').length || 0,
      approved: data?.filter(r => r.status === 'approved').length || 0,
      totalEarned: data?.reduce((sum, r) => sum + (parseFloat(r.reward_amount) || 0), 0) || 0,
    };

    setReferralStats(stats);
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'In Progress':
        return '#96D7FE';
      case 'Completed':
        return '#4ade80';
      case 'On Hold':
        return '#fbbf24';
      default:
        return '#6b7280';
    }
  };

  // Calculate which cycle we're in (0-4 for first 5, 5-9 for next 5, etc.)
  const currentCyclePosition = referralStats.approved % 5;
  const completedCycles = Math.floor(referralStats.approved / 5);

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#96D7FE" />
          <Text style={styles.loadingText}>Loading your project...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!project && !loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.errorContainer}>
          <Text style={styles.errorTitle}>⚠️ Unable to Load Project</Text>
          {error && <Text style={styles.errorText}>{error}</Text>}
          <Text style={styles.errorHint}>
            {error?.includes('No project found')
              ? 'Please contact your project manager to set up your account.'
              : 'Please check your internet connection and try again.'}
          </Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => {
              setLoading(true);
              loadData();
            }}
          >
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
            <Text style={styles.logoutButtonText}>Logout</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={styles.greeting}>Welcome back,</Text>
          <Text style={styles.name}>{homeowner?.name}!</Text>
        </View>
        <TouchableOpacity onPress={handleLogout} style={styles.logoutIcon}>
          <LogOut size={20} color="#96D7FE" strokeWidth={2.5} />
        </TouchableOpacity>
      </View>

      <ScrollView
        style={styles.scrollView}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#96D7FE"
          />
        }
      >
        {activeTab === 'overview' && (
          <>
            <LinearGradient
              colors={['#1a1a1a', '#0a0a0a']}
              style={styles.projectCard}
            >
              <View style={styles.projectHeader}>
                <View style={styles.projectInfo}>
                  <Text style={styles.projectType}>{project.projectType}</Text>
                  <Text style={styles.address}>{project.address}</Text>
                </View>
                <View
                  style={[
                    styles.statusBadge,
                    { backgroundColor: getStatusColor(project.status) },
                  ]}
                >
                  <Text style={styles.statusText}>{project.status}</Text>
                </View>
              </View>

              <View style={styles.progressSection}>
                <View style={styles.progressHeader}>
                  <Text style={styles.progressLabel}>Overall Progress</Text>
                  <Text style={styles.progressPercent}>{project.progress}%</Text>
                </View>
                <View style={styles.progressBarContainer}>
                  <View
                    style={[styles.progressBar, { width: `${project.progress}%` }]}
                  />
                </View>
              </View>

              <View style={styles.detailsGrid}>
                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>Start Date</Text>
                  <Text style={styles.detailValue}>
                    {new Date(project.startDate).toLocaleDateString()}
                  </Text>
                </View>
                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>Est. Completion</Text>
                  <Text style={styles.detailValue}>
                    {new Date(project.estimatedCompletion).toLocaleDateString()}
                  </Text>
                </View>
                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>Budget</Text>
                  <Text style={styles.detailValue}>
                    ${project.budget.toLocaleString()}
                  </Text>
                </View>
                <View style={styles.detailItem}>
                  <Text style={styles.detailLabel}>Project Manager</Text>
                  <Text style={styles.detailValue}>{project.projectManager}</Text>
                </View>
              </View>
            </LinearGradient>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Your Project Manager</Text>
              <View style={styles.managerCard}>
                <View style={styles.managerInfo}>
                  <Image
                    source={{
                      uri: project.managerPhoto || 'https://i.pravatar.cc/150?img=12'
                    }}
                    style={styles.managerPhoto}
                  />
                  <View style={styles.managerDetails}>
                    <Text style={styles.managerName}>{project.projectManager}</Text>
                    <Text style={styles.managerRole}>Project Manager</Text>
                  </View>
                </View>
                <View style={styles.contactButtons}>
                  <TouchableOpacity style={styles.contactButton} onPress={handleCall}>
                    <Phone size={20} color="#96D7FE" strokeWidth={2.5} />
                    <Text style={styles.contactButtonText}>Call</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.contactButton} onPress={handleSMS}>
                    <MessageCircle size={20} color="#96D7FE" strokeWidth={2.5} />
                    <Text style={styles.contactButtonText}>Text</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.contactButton} onPress={handleEmail}>
                    <Mail size={20} color="#96D7FE" strokeWidth={2.5} />
                    <Text style={styles.contactButtonText}>Email</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>

            <View style={styles.section}>
              <Text style={styles.sectionTitle}>What We're Doing</Text>
              <View style={styles.scopeCard}>
                {project.scope.map((item: string, index: number) => (
                  <View key={index} style={styles.scopeItem}>
                    <Text style={styles.scopeBullet}>•</Text>
                    <Text style={styles.scopeText}>{item}</Text>
                  </View>
                ))}
              </View>
            </View>
          </>
        )}

        {activeTab === 'stages' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Project Stages</Text>
            {project.stages.map((stage: any, index: number) => (
              <View
                key={stage.id}
                style={[
                  styles.stageCard,
                  stage.completed && styles.stageCardCompleted,
                ]}
              >
                <View style={styles.stageHeader}>
                  <View
                    style={[
                      styles.stageIcon,
                      stage.completed && styles.stageIconCompleted,
                    ]}
                  >
                    <Text style={styles.stageIconText}>
                      {stage.completed ? '✓' : index + 1}
                    </Text>
                  </View>
                  <View style={styles.stageInfo}>
                    <Text
                      style={[
                        styles.stageName,
                        stage.completed && styles.stageNameCompleted,
                      ]}
                    >
                      {stage.name}
                    </Text>
                    {stage.completed && stage.completedDate && (
                      <Text style={styles.stageDate}>
                        Completed: {new Date(stage.completedDate).toLocaleDateString()}
                      </Text>
                    )}
                  </View>
                </View>
              </View>
            ))}
          </View>
        )}

        {activeTab === 'photos' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              Project Photos ({project.photos.length})
            </Text>
            <PhotoGallery photos={project.photos} />
          </View>
        )}

        {activeTab === 'updates' && (
          <View style={styles.section}>
            <Text style={styles.sectionTitle}>
              Project Updates ({project.updates?.length || 0})
            </Text>
            {project.updates && project.updates.length > 0 ? (
              <View>
                {project.updates.map((update: any) => (
                  <View key={update.id} style={styles.updateCard}>
                    <View style={styles.updateHeader}>
                      <View style={styles.updateIcon}>
                        <Megaphone size={20} color="#000" strokeWidth={2.5} />
                      </View>
                      <View style={styles.updateInfo}>
                        <Text style={styles.updateTitle}>{update.title}</Text>
                        <View style={styles.updateMeta}>
                          <Text style={styles.updateDate}>
                            {new Date(update.date).toLocaleDateString('en-US', {
                              month: 'short',
                              day: 'numeric',
                              year: 'numeric',
                            })}
                          </Text>
                          <Text style={styles.updateDot}>•</Text>
                          <Text style={styles.updateAuthor}>{update.author}</Text>
                        </View>
                      </View>
                    </View>
                    <Text style={styles.updateDescription}>{update.description}</Text>
                    {update.photos && update.photos.length > 0 && (
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        style={styles.updatePhotos}
                      >
                        {update.photos.map((photo: string, index: number) => (
                          <Image
                            key={index}
                            source={{ uri: photo }}
                            style={styles.updatePhoto}
                          />
                        ))}
                      </ScrollView>
                    )}
                  </View>
                ))}
              </View>
            ) : (
              <View style={styles.emptyUpdates}>
                <Megaphone size={48} color="#666" strokeWidth={2} />
                <Text style={styles.emptyUpdatesText}>No updates yet</Text>
                <Text style={styles.emptyUpdatesSubtext}>
                  Your project manager will post updates here
                </Text>
              </View>
            )}
          </View>
        )}

        {activeTab === 'more' && (
          <View style={styles.section}>
            <View style={styles.statsCard}>
              <Text style={styles.statsTitle}>Your Referral Rewards</Text>
              <View style={styles.statsGrid}>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>${referralStats.totalEarned}</Text>
                  <Text style={styles.statLabel}>Total Earned</Text>
                </View>
                <View style={styles.statBox}>
                  <Text style={styles.statNumber}>{referralStats.approved}</Text>
                  <Text style={styles.statLabel}>Approved Referrals</Text>
                </View>
              </View>

              {/* Ice Cube Reward Tracker */}
              <View style={styles.iceCubeTracker}>
                <Text style={styles.iceCubeTitle}>Each Ice Cube is $200</Text>
                <View style={styles.iceCubesRow}>
                  {[0, 1, 2, 3].map((index) => (
                    <View key={index} style={styles.iceCubeContainer}>
                      <Text style={styles.iceCube}>
                        {currentCyclePosition > index ? '🧊' : '⬜'}
                      </Text>
                      <Text style={styles.iceCubeLabel}>$200</Text>
                    </View>
                  ))}
                </View>
                <View style={styles.iglooContainer}>
                  <Text style={styles.igloo}>
                    {currentCyclePosition === 4 || completedCycles > 0 ? '🏔️' : '⬜'}
                  </Text>
                  <Text style={styles.iglooLabel}>$400</Text>
                </View>
                <Text style={styles.iceCubeNote}>
                  {currentCyclePosition === 0 && completedCycles === 0
                    ? '🎯 Start earning! Submit your first referral below'
                    : currentCyclePosition === 4 || (currentCyclePosition === 0 && completedCycles > 0)
                    ? '🎉 Igloo unlocked! You earned $400!'
                    : `${4 - currentCyclePosition} more ice cubes to unlock the igloo!`}
                </Text>
                {completedCycles > 0 && (
                  <Text style={styles.cyclesCompleted}>
                    🏆 Completed Cycles: {completedCycles}
                  </Text>
                )}
              </View>
            </View>

            <View style={styles.referralCard}>
              <View style={styles.referralHeader}>
                <Gift size={32} color="#96D7FE" strokeWidth={2.5} />
                <Text style={styles.referralTitle}>Refer a Friend</Text>
              </View>
              <Text style={styles.referralDescription}>
                Know someone who needs roofing work? Earn $200 per approved referral, and $400 on your 5th!
              </Text>
              
              <View style={styles.referralForm}>
                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Friend's Name *</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="John Smith"
                    placeholderTextColor="#666"
                    value={referralForm.name}
                    onChangeText={(text) => setReferralForm({ ...referralForm, name: text })}
                  />
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Friend's Phone Number *</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="+1 (907) 555-1234"
                    placeholderTextColor="#666"
                    keyboardType="phone-pad"
                    value={referralForm.phone}
                    onChangeText={(text) => setReferralForm({ ...referralForm, phone: text })}
                  />
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Friend's Email (Optional)</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="john@example.com"
                    placeholderTextColor="#666"
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={referralForm.email}
                    onChangeText={(text) => setReferralForm({ ...referralForm, email: text })}
                  />
                </View>

                <View style={styles.formGroup}>
                  <Text style={styles.formLabel}>Notes (Optional)</Text>
                  <TextInput
                    style={[styles.formInput, styles.formTextArea]}
                    placeholder="Any details about their roofing needs..."
                    placeholderTextColor="#666"
                    multiline
                    numberOfLines={3}
                    value={referralForm.notes}
                    onChangeText={(text) => setReferralForm({ ...referralForm, notes: text })}
                  />
                </View>

                <TouchableOpacity
                  style={[styles.submitButton, submittingReferral && styles.submitButtonDisabled]}
                  onPress={handleSubmitReferral}
                  disabled={submittingReferral}
                >
                  {submittingReferral ? (
                    <ActivityIndicator color="#000" />
                  ) : (
                    <>
                      <Send size={20} color="#000" strokeWidth={2.5} />
                      <Text style={styles.submitButtonText}>Submit Referral</Text>
                    </>
                  )}
                </TouchableOpacity>
              </View>

              <View style={styles.rewardInfo}>
                <Text style={styles.rewardInfoTitle}>💰 Reward Structure:</Text>
                <Text style={styles.rewardInfoText}>• Ice Cubes 1-4: $200 each 🧊</Text>
                <Text style={styles.rewardInfoText}>• 5th Referral: $400 igloo! 🏔️</Text>
                <Text style={styles.rewardInfoText}>• Then resets: Next 1-4 at $200, 5th at $400</Text>
              </View>
            </View>

            <View style={styles.trackingCard}>
              <View style={styles.trackingHeader}>
                <Text style={styles.trackingTitle}>Your Referrals</Text>
                <View style={styles.trackingBadge}>
                  <Text style={styles.trackingBadgeText}>{referrals.length}</Text>
                </View>
              </View>

              {referrals.length === 0 ? (
                <View style={styles.emptyReferrals}>
                  <Gift size={48} color="#666" strokeWidth={2} />
                  <Text style={styles.emptyReferralsText}>No referrals yet</Text>
                  <Text style={styles.emptyReferralsSubtext}>
                    Submit your first referral above to start earning!
                  </Text>
                </View>
              ) : (
                <View style={styles.referralsList}>
                  {referrals.map((referral) => (
                    <View key={referral.id} style={styles.referralItem}>
                      <View style={styles.referralItemHeader}>
                        <View style={styles.referralItemInfo}>
                          <Text style={styles.referralItemName}>{referral.referred_name}</Text>
                          <Text style={styles.referralItemPhone}>{referral.referred_phone}</Text>
                        </View>
                        <View style={[
                          styles.referralStatusBadge,
                          styles[`status_${referral.status}`]
                        ]}>
                          <Text style={styles.referralStatusText}>
                            {referral.status.charAt(0).toUpperCase() + referral.status.slice(1)}
                          </Text>
                        </View>
                      </View>
                      
                      <View style={styles.referralItemFooter}>
                        <Text style={styles.referralItemDate}>
                          Submitted: {new Date(referral.created_at).toLocaleDateString()}
                        </Text>
                        {referral.status === 'approved' && referral.reward_amount > 0 && (
                          <Text style={styles.referralItemReward}>
                            {referral.reward_amount >= 400 ? '🏔️' : '🧊'} ${referral.reward_amount}
                          </Text>
                        )}
                      </View>

                      <View style={styles.statusTimeline}>
                        <View style={[styles.timelineStep, styles.timelineStepActive]}>
                          <View style={styles.timelineDot} />
                          <Text style={styles.timelineLabel}>Submitted</Text>
                        </View>
                        <View style={[
                          styles.timelineLine,
                          (referral.status === 'contacted' || referral.status === 'signed' || referral.status === 'approved') && styles.timelineLineActive
                        ]} />
                        <View style={[
                          styles.timelineStep,
                          (referral.status === 'contacted' || referral.status === 'signed' || referral.status === 'approved') && styles.timelineStepActive
                        ]}>
                          <View style={styles.timelineDot} />
                          <Text style={styles.timelineLabel}>Contacted</Text>
                        </View>
                        <View style={[
                          styles.timelineLine,
                          (referral.status === 'signed' || referral.status === 'approved') && styles.timelineLineActive
                        ]} />
                        <View style={[
                          styles.timelineStep,
                          (referral.status === 'signed' || referral.status === 'approved') && styles.timelineStepActive
                        ]}>
                          <View style={styles.timelineDot} />
                          <Text style={styles.timelineLabel}>Signed</Text>
                        </View>
                        <View style={[
                          styles.timelineLine,
                          referral.status === 'approved' && styles.timelineLineActive
                        ]} />
                        <View style={[
                          styles.timelineStep,
                          referral.status === 'approved' && styles.timelineStepActive
                        ]}>
                          <View style={styles.timelineDot} />
                          <Text style={styles.timelineLabel}>Approved</Text>
                        </View>
                      </View>
                    </View>
                  ))}
                </View>
              )}
            </View>

            <View style={styles.reviewCard}>
              <View style={styles.reviewHeader}>
                <Star size={32} color="#FFD700" strokeWidth={2.5} fill="#FFD700" />
                <Text style={styles.reviewTitle}>Leave Us a Review</Text>
              </View>
              <Text style={styles.reviewDescription}>
                Your feedback helps us improve and helps other homeowners make informed decisions.
              </Text>

              <View style={styles.reviewPlatforms}>
                <TouchableOpacity
                  style={styles.reviewPlatformButton}
                  onPress={() => Linking.openURL('https://g.page/r/CfRxWLqYWXqREBM/review')}
                >
                  <View style={styles.reviewPlatformIcon}>
                    <Text style={styles.reviewPlatformEmoji}>G</Text>
                  </View>
                  <Text style={styles.reviewPlatformText}>Google</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.reviewPlatformButton}
                  onPress={() => Linking.openURL('https://www.facebook.com/arcticroofingllc/reviews')}
                >
                  <View style={styles.reviewPlatformIcon}>
                    <Text style={styles.reviewPlatformEmoji}>f</Text>
                  </View>
                  <Text style={styles.reviewPlatformText}>Facebook</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.reviewPlatformButton}
                  onPress={() => Linking.openURL('https://www.yelp.com/biz/arctic-roofing-anchorage')}
                >
                  <View style={styles.reviewPlatformIcon}>
                    <Text style={styles.reviewPlatformEmoji}>⭐</Text>
                  </View>
                  <Text style={styles.reviewPlatformText}>Yelp</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.reviewNote}>
                💙 Thank you for choosing Arctic Roofing!
              </Text>
            </View>
          </View>
        )}

        <View style={{ height: 100 }} />
      </ScrollView>

      <View style={styles.bottomTabContainer}>
        <BlurView intensity={80} tint="dark" style={styles.bottomTabBar}>
          <TouchableOpacity
            style={styles.bottomTab}
            onPress={() => setActiveTab('overview')}
          >
            <View style={[styles.bottomTabIconContainer, activeTab === 'overview' && styles.bottomTabIconActive]}>
              <BarChart3
                size={28}
                color={activeTab === 'overview' ? '#000' : '#96D7FE'}
                strokeWidth={2.5}
              />
            </View>
            <Text style={[styles.bottomTabLabel, activeTab === 'overview' && styles.bottomTabLabelActive]}>
              Overview
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.bottomTab}
            onPress={() => setActiveTab('stages')}
          >
            <View style={[styles.bottomTabIconContainer, activeTab === 'stages' && styles.bottomTabIconActive]}>
              <CheckCircle2
                size={28}
                color={activeTab === 'stages' ? '#000' : '#96D7FE'}
                strokeWidth={2.5}
              />
              {project.stages.filter((s: any) => s.completed).length > 0 && (
                <View style={styles.bottomTabBadge}>
                  <Text style={styles.bottomTabBadgeText}>
                    {project.stages.filter((s: any) => s.completed).length}
                  </Text>
                </View>
              )}
            </View>
            <Text style={[styles.bottomTabLabel, activeTab === 'stages' && styles.bottomTabLabelActive]}>
              Stages
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.bottomTab}
            onPress={() => setActiveTab('photos')}
          >
            <View style={[styles.bottomTabIconContainer, activeTab === 'photos' && styles.bottomTabIconActive]}>
              <Camera
                size={28}
                color={activeTab === 'photos' ? '#000' : '#96D7FE'}
                strokeWidth={2.5}
              />
              {project.photos.length > 0 && (
                <View style={styles.bottomTabBadge}>
                  <Text style={styles.bottomTabBadgeText}>{project.photos.length}</Text>
                </View>
              )}
            </View>
            <Text style={[styles.bottomTabLabel, activeTab === 'photos' && styles.bottomTabLabelActive]}>
              Photos
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.bottomTab}
            onPress={() => setActiveTab('updates')}
          >
            <View style={[styles.bottomTabIconContainer, activeTab === 'updates' && styles.bottomTabIconActive]}>
              <Megaphone
                size={28}
                color={activeTab === 'updates' ? '#000' : '#96D7FE'}
                strokeWidth={2.5}
              />
              {project.updates && project.updates.length > 0 && (
                <View style={styles.bottomTabBadge}>
                  <Text style={styles.bottomTabBadgeText}>{project.updates.length}</Text>
                </View>
              )}
            </View>
            <Text style={[styles.bottomTabLabel, activeTab === 'updates' && styles.bottomTabLabelActive]}>
              Updates
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.bottomTab}
            onPress={() => setActiveTab('more')}
          >
            <View style={[styles.bottomTabIconContainer, activeTab === 'more' && styles.bottomTabIconActive]}>
              <Gift
                size={28}
                color={activeTab === 'more' ? '#000' : '#96D7FE'}
                strokeWidth={2.5}
              />
            </View>
            <Text style={[styles.bottomTabLabel, activeTab === 'more' && styles.bottomTabLabelActive]}>
              More
            </Text>
          </TouchableOpacity>
        </BlurView>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  scrollView: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    color: '#96D7FE',
    marginTop: 16,
    fontSize: 16,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 12,
  },
  errorText: {
    color: '#fff',
    fontSize: 16,
    marginBottom: 8,
    textAlign: 'center',
  },
  errorHint: {
    color: '#666',
    fontSize: 14,
    textAlign: 'center',
    marginTop: 8,
    marginBottom: 20,
    paddingHorizontal: 20,
  },
  retryButton: {
    backgroundColor: '#96D7FE',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
    marginBottom: 12,
  },
  retryButtonText: {
    color: '#000',
    fontSize: 16,
    fontWeight: 'bold',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    paddingTop: 10,
  },
  greeting: {
    color: '#666',
    fontSize: 16,
  },
  name: {
    color: '#fff',
    fontSize: 28,
    fontWeight: 'bold',
  },
  logoutIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#1a1a1a',
    borderWidth: 1,
    borderColor: '#333',
    justifyContent: 'center',
    alignItems: 'center',
  },
  projectCard: {
    margin: 20,
    marginTop: 10,
    padding: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#333',
  },
  projectHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 20,
  },
  projectInfo: {
    flex: 1,
  },
  projectType: {
    color: '#fff',
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  address: {
    color: '#666',
    fontSize: 14,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  statusText: {
    color: '#000',
    fontSize: 12,
    fontWeight: 'bold',
  },
  progressSection: {
    marginBottom: 20,
  },
  progressHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  progressLabel: {
    color: '#666',
    fontSize: 14,
  },
  progressPercent: {
    color: '#96D7FE',
    fontSize: 20,
    fontWeight: 'bold',
  },
  progressBarContainer: {
    height: 8,
    backgroundColor: '#1a1a1a',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressBar: {
    height: '100%',
    backgroundColor: '#96D7FE',
    borderRadius: 4,
  },
  detailsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 10,
  },
  detailItem: {
    width: '50%',
    marginBottom: 16,
  },
  detailLabel: {
    color: '#666',
    fontSize: 12,
    marginBottom: 4,
  },
  detailValue: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  section: {
    padding: 20,
    paddingTop: 0,
  },
  sectionTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  managerCard: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#333',
  },
  managerInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  managerPhoto: {
    width: 70,
    height: 70,
    borderRadius: 35,
    borderWidth: 3,
    borderColor: '#96D7FE',
    marginRight: 16,
  },
  managerDetails: {
    flex: 1,
  },
  managerName: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  managerRole: {
    color: '#96D7FE',
    fontSize: 14,
  },
  contactButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  contactButton: {
    flex: 1,
    backgroundColor: 'rgba(150, 215, 254, 0.1)',
    borderWidth: 1,
    borderColor: '#96D7FE',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    gap: 6,
  },
  contactButtonText: {
    color: '#96D7FE',
    fontSize: 13,
    fontWeight: '600',
  },
  stageCard: {
    backgroundColor: '#1a1a1a',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#333',
  },
  stageCardCompleted: {
    backgroundColor: '#0a2f1a',
    borderColor: '#4ade80',
  },
  stageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  stageIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#333',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  stageIconCompleted: {
    backgroundColor: '#4ade80',
  },
  stageIconText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  stageInfo: {
    flex: 1,
  },
  stageName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  stageNameCompleted: {
    color: '#4ade80',
  },
  stageDate: {
    color: '#666',
    fontSize: 12,
    marginTop: 4,
  },
  scopeCard: {
    backgroundColor: '#1a1a1a',
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#333',
  },
  scopeItem: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  scopeBullet: {
    color: '#96D7FE',
    fontSize: 20,
    marginRight: 12,
    marginTop: -4,
  },
  scopeText: {
    color: '#fff',
    fontSize: 15,
    flex: 1,
    lineHeight: 22,
  },
  logoutButton: {
    backgroundColor: '#96D7FE',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  logoutButtonText: {
    color: '#000',
    fontSize: 16,
    fontWeight: 'bold',
  },
  updateCard: {
    backgroundColor: '#1a1a1a',
    padding: 16,
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#333',
  },
  updateHeader: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  updateIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#96D7FE',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  updateInfo: {
    flex: 1,
  },
  updateTitle: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  updateMeta: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  updateDate: {
    color: '#96D7FE',
    fontSize: 12,
  },
  updateDot: {
    color: '#666',
    fontSize: 12,
    marginHorizontal: 6,
  },
  updateAuthor: {
    color: '#666',
    fontSize: 12,
  },
  updateDescription: {
    color: '#fff',
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 12,
  },
  updatePhotos: {
    marginTop: 8,
  },
  updatePhoto: {
    width: 120,
    height: 120,
    borderRadius: 8,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#333',
  },
  emptyUpdates: {
    padding: 40,
    alignItems: 'center',
    backgroundColor: '#1a1a1a',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#333',
  },
  emptyUpdatesText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginTop: 12,
    marginBottom: 4,
  },
  emptyUpdatesSubtext: {
    color: '#666',
    fontSize: 14,
    textAlign: 'center',
  },
  statsCard: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#96D7FE',
    marginBottom: 20,
  },
  statsTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 16,
    textAlign: 'center',
  },
  statsGrid: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 20,
  },
  statBox: {
    flex: 1,
    backgroundColor: '#000',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#333',
  },
  statNumber: {
    color: '#96D7FE',
    fontSize: 32,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  statLabel: {
    color: '#666',
    fontSize: 12,
    textAlign: 'center',
  },
  iceCubeTracker: {
    backgroundColor: '#000',
    borderRadius: 12,
    padding: 20,
    borderWidth: 1,
    borderColor: '#333',
    alignItems: 'center',
  },
  iceCubeTitle: {
    color: '#96D7FE',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 16,
  },
  iceCubesRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 16,
    marginBottom: 20,
  },
  iceCubeContainer: {
    alignItems: 'center',
  },
  iceCube: {
    fontSize: 48,
    marginBottom: 8,
  },
  iceCubeLabel: {
    color: '#96D7FE',
    fontSize: 14,
    fontWeight: 'bold',
  },
  iglooContainer: {
    alignItems: 'center',
    marginBottom: 16,
  },
  igloo: {
    fontSize: 64,
    marginBottom: 8,
  },
  iglooLabel: {
    color: '#FFD700',
    fontSize: 18,
    fontWeight: 'bold',
  },
  iceCubeNote: {
    color: '#96D7FE',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  cyclesCompleted: {
    color: '#FFD700',
    fontSize: 14,
    fontWeight: 'bold',
    marginTop: 12,
  },
  referralCard: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#96D7FE',
    marginBottom: 20,
  },
  referralHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  referralTitle: {
    color: '#fff',
    fontSize: 22,
    fontWeight: 'bold',
  },
  referralDescription: {
    color: '#ccc',
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 20,
  },
  referralForm: {
    marginBottom: 20,
  },
  formGroup: {
    marginBottom: 16,
  },
  formLabel: {
    color: '#96D7FE',
    fontSize: 14,
    fontWeight: '600',
    marginBottom: 8,
  },
  formInput: {
    backgroundColor: '#000',
    borderWidth: 1,
    borderColor: '#333',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: '#fff',
    fontSize: 16,
  },
  formTextArea: {
    height: 80,
    textAlignVertical: 'top',
    paddingTop: 14,
  },
  submitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#96D7FE',
    paddingVertical: 16,
    borderRadius: 12,
    gap: 8,
  },
  submitButtonDisabled: {
    opacity: 0.6,
  },
  submitButtonText: {
    color: '#000',
    fontSize: 16,
    fontWeight: 'bold',
  },
  rewardInfo: {
    backgroundColor: '#000',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#333',
  },
  rewardInfoTitle: {
    color: '#96D7FE',
    fontSize: 14,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  rewardInfoText: {
    color: '#ccc',
    fontSize: 13,
    lineHeight: 20,
  },
  trackingCard: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#333',
    marginBottom: 20,
  },
  trackingHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  trackingTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  trackingBadge: {
    backgroundColor: '#96D7FE',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  trackingBadgeText: {
    color: '#000',
    fontSize: 14,
    fontWeight: 'bold',
  },
  emptyReferrals: {
    padding: 40,
    alignItems: 'center',
  },
  emptyReferralsText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    marginTop: 12,
    marginBottom: 4,
  },
  emptyReferralsSubtext: {
    color: '#666',
    fontSize: 14,
    textAlign: 'center',
  },
  referralsList: {
    gap: 12,
  },
  referralItem: {
    backgroundColor: '#000',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#333',
  },
  referralItemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  referralItemInfo: {
    flex: 1,
  },
  referralItemName: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  referralItemPhone: {
    color: '#666',
    fontSize: 14,
  },
  referralStatusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  status_pending: {
    backgroundColor: '#fbbf24',
  },
  status_contacted: {
    backgroundColor: '#60a5fa',
  },
  status_signed: {
    backgroundColor: '#a78bfa',
  },
  status_approved: {
    backgroundColor: '#4ade80',
  },
  status_rejected: {
    backgroundColor: '#ef4444',
  },
  referralStatusText: {
    color: '#000',
    fontSize: 12,
    fontWeight: 'bold',
  },
  referralItemFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  referralItemDate: {
    color: '#666',
    fontSize: 12,
  },
  referralItemReward: {
    color: '#4ade80',
    fontSize: 16,
    fontWeight: 'bold',
  },
  statusTimeline: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  timelineStep: {
    alignItems: 'center',
    opacity: 0.3,
  },
  timelineStepActive: {
    opacity: 1,
  },
  timelineDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#96D7FE',
    marginBottom: 4,
  },
  timelineLabel: {
    color: '#666',
    fontSize: 10,
  },
  timelineLine: {
    flex: 1,
    height: 2,
    backgroundColor: '#333',
    marginHorizontal: 4,
  },
  timelineLineActive: {
    backgroundColor: '#96D7FE',
  },
  reviewCard: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#FFD700',
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 12,
  },
  reviewTitle: {
    color: '#fff',
    fontSize: 22,
    fontWeight: 'bold',
  },
  reviewDescription: {
    color: '#ccc',
    fontSize: 15,
    lineHeight: 22,
    marginBottom: 20,
  },
  reviewPlatforms: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  reviewPlatformButton: {
    flex: 1,
    backgroundColor: '#000',
    borderRadius: 12,
    padding: 16,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#333',
  },
  reviewPlatformIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#96D7FE',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  reviewPlatformEmoji: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#000',
  },
  reviewPlatformText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  reviewNote: {
    color: '#96D7FE',
    fontSize: 14,
    textAlign: 'center',
  },
  bottomTabContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    paddingBottom: 20,
    paddingHorizontal: 16,
  },
  bottomTabBar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(20, 20, 20, 0.6)',
    borderRadius: 35,
    paddingVertical: 14,
    paddingHorizontal: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(150, 215, 254, 0.4)',
    shadowColor: '#96D7FE',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.6,
    shadowRadius: 30,
    elevation: 15,
    overflow: 'hidden',
  },
  bottomTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
  },
  bottomTabIconContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
    position: 'relative',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  bottomTabIconActive: {
    backgroundColor: 'rgba(150, 215, 254, 0.95)',
    shadowColor: '#96D7FE',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.8,
    shadowRadius: 16,
    transform: [{ scale: 1.05 }],
  },
  bottomTabLabel: {
    fontSize: 11,
    color: '#888',
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  bottomTabLabelActive: {
    color: '#96D7FE',
    fontWeight: 'bold',
    textShadowColor: 'rgba(150, 215, 254, 0.5)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  bottomTabBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: '#ff3b30',
    borderRadius: 12,
    minWidth: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    borderWidth: 2.5,
    borderColor: 'rgba(0, 0, 0, 0.9)',
    shadowColor: '#ff3b30',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.6,
    shadowRadius: 6,
  },
  bottomTabBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: 'bold',
  },
});
